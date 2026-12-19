import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Output, ViewChild, inject} from '@angular/core';
import {Icon} from './visuals';
import type {MoveDraft} from './commands';

interface Paths {src:string; dst:string}
interface Plan extends Paths {ticket:string; create:boolean; undo:boolean}
interface Listing {
  files:{name:string;folder:string}[];
  truncated:boolean;
  history:(Paths & {id:number; created:string; status:string; reverse_of:number|null})[];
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
  `],
  template:`
  <dialog #panel aria-label="Organize files" class="finder" (close)="!panel.open && reset()" (cancel)="busy && $event.preventDefault()">
    <div class="title">Organize files<button class="icon" title="Close organizer" [disabled]="busy" (click)="panel.close()"><ae-icon name="close"/></button></div>
    @if (draft) {
      <div class="selection"><small>Requested change · awaiting review</small>{{draft.src}} → {{draft.folder ? draft.folder+'/' : ''}}{{draft.name}}</div>
    }
    @if (enabled===false) {
      <p>Write access is off. To try organizing without changing files, open Find files and choose Try sample files or use your current selection. Then choose Organize preview.</p>
      <button class="primary" (click)="panel.close(); browse.emit()">Open Find files</button>
      <p>For real moves and renames, connect one folder with Docker. See docs/organizer.md in the project.</p>
    } @else if (enabled) {
      @if (!data) {
        <p>Connect to the folder mounted by Docker. Get the code from your local terminal.</p>
        <code>docker compose exec -T organizer cat /tmp/approval</code>
        <label>Organizer code<input type="password" autocomplete="off" maxlength="32" [value]="code" [disabled]="busy"
          (input)="code=$any($event.target).value.trim()"></label>
        <button class="primary" [disabled]="busy || code.length!==32" (click)="refresh()">Connect</button>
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
          <button [disabled]="busy" (click)="refresh()">Refresh</button>
        </div>
        @if (data.history.length) {<p>Recent activity</p>}
        @for (row of data.history; track row.id) {
          <div class="entry"><small>{{row.created}} UTC · {{row.status}}</small>{{row.src}} → {{row.dst}}
            @if (row.status==='done' && !row.reverse_of) {
              <button [disabled]="busy" (click)="preview(row.id)">Preview undo</button>
            }
          </div>
        }
      }
    }
    <p role="status">{{busy?'Checking organizer…':message}}</p>
  </dialog>`
})
export class FileOrganizer {
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  @Output() browse=new EventEmitter<void>();
  private cd=inject(ChangeDetectorRef);
  enabled?:boolean;
  data?:Listing;
  plan?:Plan;
  busy=false;
  message='';
  code='';
  src='';
  folder='';
  name='';
  draft?:MoveDraft;

  reset() {
    this.draft=undefined;
    this.data=this.plan=this.enabled=undefined;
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

  private resetConnection() {
    this.reset();
    this.enabled=true;
  }

  private async run(task:()=>Promise<void>) {
    if(this.busy) return;
    this.busy=true;
    this.message='';
    try {await task();}
    catch(error) {
      this.message=error instanceof Error?error.message:'Organizer unavailable.';
    } finally {this.busy=false; this.cd.markForCheck();}
  }

  choose(name:string) {
    if(name) {this.draft=undefined;this.message='';}
    this.src=this.name=name;
    this.folder=this.data?.files.find(f=>f.name===name)?.folder??'';
  }

  private async load() {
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
