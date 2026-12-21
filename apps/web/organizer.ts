import {ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, OnDestroy, Output, ViewChild, inject} from '@angular/core';
import {Icon} from './visuals';
import type {MoveDraft} from './commands';

interface Paths {src:string; dst:string}
interface Plan extends Paths {ticket:string; create:boolean; undo:boolean}
interface Recovery extends Paths {ticket:string; id:number; completed:boolean; undo:boolean}
interface BatchPlan {ticket:string; undo:boolean; moves:(Paths & {create:boolean})[]}
interface Candidate {name:string;folder:string;year:string;selected:boolean;destination:string}
interface Receipt {batch:string;moves:Listing['history']}
interface ReceiptPage {items:Receipt[];next:number|null}
interface Listing {
  files:{name:string;folder:string;year:string}[];
  truncated:boolean;
  history:(Paths & {id:number; created:string; status:string; reverse_of:number|null;batch:string|null;
    sourceState?:string;targetState?:string})[];
}

@Component({
  selector:'file-organizer', standalone:true, imports:[Icon],
  styles:[`
    label{display:block;margin:12px 0}
    input,select{display:block;background:var(--soft);border:1px solid var(--edge);
      color:inherit;width:100%;padding:10px;border-radius:10px;font:inherit}
    option{background:var(--soft)}
    code,.entry{overflow-wrap:anywhere}
    .entry{border-top:1px solid var(--edge);padding:10px 0}
    strong{color:var(--accent)}
    .pick{display:flex;align-items:center;gap:8px;overflow-wrap:anywhere}
    .pick input{width:auto;accent-color:var(--accent)}
    .batch-list{max-height:42dvh;overflow:auto}
    .batch-list label{margin:6px 0}
    .batch-list strong{display:block}
  `],
  template:`
  <dialog #panel aria-label="Organize files" class="finder" (close)="!panel.open && reset()" (cancel)="busy && $event.preventDefault()"
    (input)="activity()" (click)="activity()" (keydown)="activity()">
    <div class="title">Organize files<button class="icon" title="Close organizer" [disabled]="busy" (click)="panel.close()"><ae-icon name="close"/></button></div>
    @if (draft) {
      <div class="selection"><small>Requested change · awaiting review</small>{{draft.src}} → {{draft.folder ? draft.folder+'/' : ''}}{{draft.name}}</div>
    }
    @if (enabled===false) {
      <p>Write access is off. To try organizing without changing files, open Find files and choose Try sample files or use your current selection. Then choose Organize preview.</p>
      <button class="primary" (click)="panel.close(); browse.emit()">Open Find files</button>
      <p>For real moves and renames, connect one folder with Docker. See docs/organizer.md in the project.</p>
    } @else if (enabled) {
      <details>
        <summary>Remove folder access in Docker</summary>
        <p>Disconnecting ends this browser session. Docker keeps the folder mounted and submitted moves can finish.</p>
        <p>Wait for operations to finish. From the project folder run <code>docker compose down</code> with the organizer still configured. This stops all project services. Leave off <code>-v</code> to preserve volumes.</p>
        <p>In <code>.env</code>, remove <code>compose.organizer.yaml</code> from <code>COMPOSE_FILE</code> and remove <code>ORGANIZER_FOLDER</code>. Run <code>docker compose up -d --wait</code> and reopen the organizer to verify write access is off.</p>
      </details>
      @if(data){
        <div class="actions"><small>Browser disconnects after 5 minutes idle.</small>
          <button [disabled]="busy" (click)="resetConnection()">Disconnect session</button>
        </div>
        <small>Disconnect session clears the code and previews in this tab. Docker keeps the folder mounted.</small>
        @if (!recovery && !batch && !plan && !candidates.length && data.history[0]?.status==='pending') {
          <div class="selection" role="alert">
            <strong>Unconfirmed moves</strong>
            <p>Inspect both paths before retrying. Linked names can share the same data. Avoid editing either copy until verified.</p>
            @for (row of data.history; track row.id) {
              @if (row.status==='pending') {
                <div class="entry">
                  <small>#{{row.id}} · {{row.created}} UTC</small>
                  <div>From {{row.src}} · {{row.sourceState}}</div>
                  <div>To {{row.dst}} · {{row.targetState}}</div>
                  <button [disabled]="busy" (click)="reviewRecovery(row.id)">Review recovery #{{row.id}}</button>
                </div>
              }
            }
            <small>Metadata only. Refresh to check again. No automatic retry.</small>
          </div>
        }
      }
      @if (!data) {
        <p>Connect to the folder mounted by Docker. Get the code from your local terminal.</p>
        <code>docker compose exec -T organizer cat /tmp/approval</code>
        <label>Organizer code<input type="password" autocomplete="off" maxlength="32" [value]="code" [disabled]="busy"
          (input)="code=$any($event.target).value.trim()"></label>
        <button class="primary" [disabled]="busy || code.length!==32" (click)="refresh()">Connect</button>
      } @else if (recovery; as r) {
        <h3>Review interrupted {{r.undo?'restore':'move'}} #{{r.id}}</h3>
        <div class="selection">
          <small>From · {{r.completed?'Missing':'Matching metadata'}}</small>{{r.src}}
          <small>To · {{r.completed?'Matching metadata':'Missing'}}</small>{{r.dst}}
        </div>
        <p>Verify the matching file yourself. Metadata cannot confirm its contents.</p>
        <p>Record this {{r.undo?'restore':'move'}} as {{r.completed?'completed':'failed'}}.
          @if (r.completed && r.undo) {The original move will be marked undone.}
          Only the journal changes. No files will move. This preview expires in two minutes.</p>
        <div class="actions">
          <button [disabled]="busy" (click)="recovery=undefined;message=''">Cancel</button>
          <button class="primary" [disabled]="busy" (click)="resolveRecovery()">Confirm journal update</button>
        </div>
      } @else if (batch; as b) {
        <p>Review all {{b.moves.length}} {{b.undo?'restores':'moves'}}. Approval expires in two minutes.</p>
        <div class="batch-list">
          @for(item of b.moves;track item.src){
            <div class="entry">{{item.src}} → <strong>{{item.dst}}</strong>
              @if(item.create){<small>New destination folder</small>}
            </div>
          }
        </div>
        <p>Changes run in order. If one fails, earlier changes remain. Check Recent activity for undo.</p>
        <div class="actions">
          <button [disabled]="busy" (click)="batch=undefined;message=''">Cancel</button>
          <button class="primary" [disabled]="busy" (click)="approveBatch()">Approve {{b.moves.length}} {{b.undo?'restores':'moves'}}</button>
        </div>
      } @else if (candidates.length) {
        <label>Group by<select aria-label="Group by" [disabled]="busy" (change)="group($any($event.target).value)">
          <option value="format" [selected]="!byYear">File type</option>
          <option value="year" [selected]="byYear">Modified year (UTC)</option>
        </select></label>
        <small>Choose 2–20 documents. Edit the suggested folders below. Changing the grouping resets folder edits.</small>
        <div class="batch-list">
          @for(item of candidates;track item.name){
            <div class="entry">
              <label class="pick"><input type="checkbox" [checked]="item.selected"
                [disabled]="busy || (!item.selected && selected.length>=20)"
                (change)="item.selected=!item.selected;message=''">{{item.name}}</label>
              <small>{{byYear?'Modified in '+item.year:'File type · '+item.name.split('.').pop()}} → {{item.destination}}</small>
              @if(item.selected){
                <label>Folder for {{item.name}}<input maxlength="150" [disabled]="busy" [value]="item.destination"
                  (input)="item.destination=$any($event.target).value;message=''"></label>
              }
            </div>
          }
        </div>
        <div class="actions">
          <button [disabled]="busy" (click)="candidates=[];message=''">Back</button>
          <button class="primary" [disabled]="busy || !validBatch" (click)="previewBatch()">Preview {{selected.length}} {{selected.length===1?'move':'moves'}}</button>
        </div>
      } @else if (plan) {
        <p>Review this {{plan.undo?'undo':'move'}} before changing the file on disk.</p>
        <div class="selection"><small>From</small>{{plan.src}}<small>To</small><strong>{{plan.dst}}</strong>
          @if (plan.create) {<p>Creates the folder {{plan.dst.split('/')[0]}}.</p>}
        </div>
        <p>This preview expires in two minutes.</p>
        <div class="actions">
          <button [disabled]="busy" (click)="plan=undefined; message=''">Cancel</button>
          <button class="primary" [disabled]="busy" (click)="approve()">Approve {{plan.undo?'undo':'move'}}</button>
        </div>
      } @else {
        <p>Only documents in the connected folder are listed. File contents stay out of chat.</p>
        @if (data.files.length) {
          <label>Document<select [disabled]="busy" (change)="choose($any($event.target).value)">
            @if (!src) {<option value="" selected disabled>Choose a document</option>}
            @for (f of data.files; track f.name) {<option [value]="f.name" [selected]="src===f.name">{{f.name}}</option>}
          </select></label>
          <label>Destination folder (leave blank to rename here)<input maxlength="150" [disabled]="busy" [value]="folder" (input)="folder=$any($event.target).value"></label>
          <label>File name<input maxlength="150" [disabled]="busy" [value]="name" (input)="name=$any($event.target).value"></label>
        } @else {<p>No eligible documents at the top level.</p>}
        @if (data.truncated) {<small>Partial list. Scans up to 2,000 entries and shows up to 100 documents.</small>}
        <div class="actions">
          @if (src) {<button class="primary" [disabled]="busy || !name" (click)="preview()">Preview move</button>}
          @if(data.files.length>1){<button class="primary" [disabled]="busy" (click)="startBatch()">Organize multiple files</button>}
          <button [disabled]="busy" (click)="refresh()">Refresh</button>
        </div>
        <div class="actions">
          <button [disabled]="busy" (click)="toggleReceipts()">{{receipts?'Hide receipts':'Batch receipts'}}</button>
        </div>
        @if (receipts; as page) {
          <p>Batch receipts · newest first</p>
          <small>Earlier versions recorded only attempted moves. A receipt cannot confirm the current file contents.</small>
          @for (receipt of page.items; track receipt.batch) {
            <details class="entry">
              <summary>{{receipt.moves[0].reverse_of?'Restore':'Move'}} · {{receipt.moves[0].created}} UTC · {{receipt.batch.slice(0,8)}} · {{receipt.moves.length}} recorded</summary>
              @for (move of receipt.moves; track move.id) {
                <div class="entry">
                  <small>#{{move.id}} · {{move.status==='not_started'?'not started':move.status}}</small>
                  {{move.src}} → {{move.dst}}
                  @if (move.status==='done' && !move.reverse_of) {
                    <button [disabled]="busy" (click)="preview(move.id)">Review individual undo</button>
                  }
                </div>
              }
              @if (canRestore(receipt)) {
                <button [disabled]="busy" (click)="previewBatch(receipt.moves[0].id)">Review remaining batch undo</button>
              }
            </details>
          } @empty { <p>No batches recorded for this folder.</p> }
          <div class="actions">
            @if (olderPage) {<button [disabled]="busy" (click)="showReceipts()">Newest receipts</button>}
            @if (page.next) {<button [disabled]="busy" (click)="showReceipts(page.next)">Older receipts</button>}
          </div>
        } @else {
        @if (data.history.length) {<p>Recent activity</p>}
        @for (row of data.history; track row.id) {
          <div class="entry"><small>{{row.created}} UTC · {{row.status}}@if(row.batch){ · Batch {{row.batch.slice(0,8)}} }</small>{{row.src}} → {{row.dst}}
            @if (row.status==='done' && !row.reverse_of) {
              @if(row.batch && firstInBatch(row.id,row.batch)){
                <button class="primary" [disabled]="busy" (click)="previewBatch(row.id)">Preview batch undo</button>
              }
              <button [disabled]="busy" (click)="preview(row.id)">Preview undo</button>
            } @else if (row.status.startsWith('confirmed_')) {
              <small>Journal review of #{{row.reverse_of}} · no files moved</small>
            }
          </div>
        }
        }
      }
    }
    <p role="status">{{busy?'Checking organizer…':message}}</p>
  </dialog>`
})
export class FileOrganizer implements OnDestroy {
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  @Output() browse=new EventEmitter<void>();
  private cd=inject(ChangeDetectorRef);
  enabled?:boolean;
  data?:Listing;
  receipts?:ReceiptPage;
  olderPage=false;
  plan?:Plan;
  recovery?:Recovery;
  batch?:BatchPlan;
  candidates:Candidate[]=[];
  byYear=false;
  busy=false;
  message='';
  code='';
  src='';
  folder='';
  name='';
  draft?:MoveDraft;
  private expires=0;
  private timer?:number;

  ngOnDestroy(){clearTimeout(this.timer);}

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  expired(){
    if(!this.expires || this.busy || Date.now()<this.expires) return false;
    this.resetConnection();
    this.message='Disconnected after five minutes idle. Enter the code again.';
    this.cd.markForCheck();
    return true;
  }

  activity(){
    if(this.expired() || !this.code) return;
    clearTimeout(this.timer);
    this.expires=Date.now()+300000;
    this.timer=window.setTimeout(()=>this.expired(),300000);
  }

  reset() {
    clearTimeout(this.timer);
    this.expires=0;
    this.batch=undefined;
    this.candidates=[];
    this.draft=undefined;
    this.data=this.plan=this.enabled=undefined;
    this.recovery=undefined;
    this.receipts=undefined;
    this.message=this.code=this.src=this.folder=this.name='';
  }

  open(draft?:MoveDraft) {
    this.reset();
    this.draft=draft;
    this.panel.nativeElement.showModal();
    this.run(async()=>{this.enabled=(await this.request<{enabled:boolean}>('status')).enabled;});
  }

  private async request<T>(action:string, body?:object):Promise<T> {
    const response=await fetch('/api/v1/organizer/'+action,{
      method:body?'POST':'GET', headers:{'X-Aether':'local','Content-Type':'application/json','X-Approval':this.code},
      body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)
    });
    const result=await response.json();
    if (!response.ok) {
      if(response.status===403) this.resetConnection();
      throw new Error(typeof result.detail==='string'?result.detail:'Check the document and folder names.');
    }
    return result;
  }

  resetConnection() {
    this.reset();
    this.enabled=true;
  }

  private async run(task:()=>Promise<void>) {
    if(this.busy || this.expired()) return;
    this.busy=true;
    this.message='';
    try {await task();}
    catch(error) {
      this.message=error instanceof Error?error.message:'Organizer unavailable.';
    } finally {this.busy=false; this.activity();this.cd.markForCheck();}
  }

  choose(name:string) {
    if(name) {this.draft=undefined;this.message='';}
    this.src=this.name=name;
    this.folder=this.data?.files.find(f=>f.name===name)?.folder??'';
  }

  private async load() {
    this.receipts=undefined;
    this.data=await this.request<Listing>('list',{});
    if(this.draft) {
      const {src,folder,name}=this.draft;
      if(!this.data.files.some(file=>file.name===src)) {
        this.choose('');
        this.message='No exact match for '+src+'. Check the folder and spelling or select a document manually.';
        return;
      }
      this.src=src; this.folder=folder; this.name=name;
      this.draft=undefined;
      this.message='Check the requested paths and preview the move.';
      return;
    }
    this.choose(this.data.files[0]?.name??'');
  }

  refresh() {this.run(()=>this.load());}

  reviewRecovery(id:number) {
    this.run(async()=>{
      this.recovery=await this.request<Recovery>('recovery-preview',{id});
    });
  }

  resolveRecovery() {
    const review=this.recovery;
    if(!review) return;
    this.run(async()=>{
      this.recovery=undefined;
      try {
        await this.request('resolve',{ticket:review.ticket});
        await this.load();
        this.message='Journal updated. No files moved.';
      } catch(error) {
        throw new Error(String(error)+' Refresh recent activity before retrying.');
      }
    });
  }

  toggleReceipts() {
    if(this.receipts) this.receipts=undefined;
    else this.showReceipts();
  }
  showReceipts(before:number|null=null) {
    this.run(async()=>{
      this.receipts=await this.request<ReceiptPage>('receipts',{before});
      this.olderPage=before!==null;
    });
  }
  canRestore(receipt:Receipt) {
    return !receipt.moves.some(m=>m.status==='pending' || m.reverse_of) &&
      receipt.moves.some(m=>m.status==='done');
  }

  get selected(){return this.candidates.filter(c=>c.selected);}
  get validBatch(){
    return this.selected.length>=2 && this.selected.length<=20 &&
      this.selected.every(c=>c.destination.trim() && !/[\\/]/.test(c.destination));
  }
  startBatch(){
    this.message='';
    this.candidates=(this.data?.files || []).map(f=>({...f,selected:false,destination:f.folder}));
    this.group('format');
  }
  group(value:string){
    this.byYear=value==='year';
    for(const c of this.candidates) c.destination=this.byYear?c.year:c.folder;
    this.message='';
  }
  firstInBatch(id:number,batch:string){
    return this.data?.history.find(h=>h.batch===batch && h.status==='done' && !h.reverse_of)?.id===id;
  }
  previewBatch(id?:number){
    this.run(async()=>{
      const moves=this.selected.map(c=>({src:c.name,dst:c.destination.trim()+'/'+c.name}));
      this.batch=await this.request<BatchPlan>(id?'batch-undo-preview':'batch-preview',id?{id}:{moves});
    });
  }
  approveBatch(){
    const b=this.batch;
    if(!b) return;
    this.run(async()=>{
      this.batch=undefined;
      this.candidates=[];
      try{
        await this.request('approve',{ticket:b.ticket});
      }catch(error){
        if(this.code){
          try{await this.load();}catch{this.data=undefined;}
        }
        throw new Error(String(error)+' Check recent activity before retrying.');
      }
      this.data=undefined;
      await this.load();
      this.message=b.moves.length+(b.moves.length===1?' document':' documents')+(b.undo?' restored.':' moved.');
    });
  }

  preview(id?:number) {
    this.run(async()=>{
      const dst=(this.folder?this.folder+'/':'')+this.name;
      this.plan=await this.request<Plan>(id?'undo-preview':'preview',id?{id}:{src:this.src,dst});
    });
  }

  approve() {
    const plan=this.plan;
    if(!plan) return;
    this.run(async()=>{
      this.plan=undefined;
      try {
        await this.request('approve',{ticket:plan.ticket});
        await this.load();
        this.message=plan.undo?'File restored.':'File moved.';
      } catch(error) {
        throw new Error((error instanceof Error?error.message+' ':'')+'Refresh and check recent activity before retrying.');
      }
    });
  }
}
