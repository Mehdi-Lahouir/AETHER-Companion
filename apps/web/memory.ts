import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Output, ViewChild, inject} from '@angular/core';
import {Icon} from './visuals';

type Memory = {
  id:string; revision:number; content:string; category:string; approved:boolean;
  source:string|null; confidence:number; pinned:boolean; conflict:boolean; indexed:boolean;
  expires_at:string|null; versions:{revision:number;content:string}[];
};
type Overview = {policy:string; encoder:string; items:Memory[]};

@Component({
  selector:'memory-center',
  standalone:true,
  imports:[Icon],
  template:`
    <button class="memory-link" (click)="open()">
      <ae-icon name="memory"/>Memory
      @if (pending) { <small>{{pending}} to review</small> }
    </button>
    <dialog #panel aria-label="Memory" class="memory-panel" (close)="reset()">
      <div class="title">Memory<button class="icon" title="Close memory" (click)="panel.close()"><ae-icon name="close"/></button></div>
      <p>Approved notes can inform future chats. Temporary and project-linked chats skip memory. Notes and suggestions are shared locally. JSON exports include versions and are unencrypted.</p>
      @if (error) { <div role="alert">{{error}}</div> }
      <fieldset [disabled]="busy">
        <label class="policy">Capture policy
          <select aria-label="Capture policy" [value]="data.policy" (change)="setPolicy($any($event.target).value)">
            <option value="strict">Strict</option>
            <option value="balanced">Balanced</option>
            <option value="manual">Manual</option>
          </select>
        </label>
        <small>{{descriptions[data.policy]}}</small>
        <div class="actions">
          <button class="primary" (click)="edit()"><ae-icon name="plus"/>Add memory</button>
          <button (click)="download()" [disabled]="!data.items.length"><ae-icon name="export"/>Export JSON</button>
        </div>
        @if (editing) {
          <form (submit)="$event.preventDefault();save()">
            <textarea maxlength="400" aria-label="Memory content" placeholder="What should AETHER remember?" rows="3" [value]="content" (input)="content=$any($event.target).value"></textarea>
            <div class="options">
              <select aria-label="Category" [value]="category" (change)="category=$any($event.target).value">
                @for (c of categories; track c) {<option [value]="c" [selected]="category===c">{{c}}</option>}
              </select>
              <select aria-label="Retention" [value]="days" (change)="days=$any($event.target).value">
                @if (editing.id) {<option value="keep">Keep expiry</option>}
                <option value="">No expiry</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="365">1 year</option>
              </select>
              <label><input type="checkbox" [checked]="pinned" (change)="pinned=$any($event.target).checked"> Pin</label>
            </div>
            <div class="actions">
              <button type="submit" class="primary" [disabled]="!content.trim()">{{editing.id && !editing.approved ? 'Approve changes' : 'Save memory'}}</button>
              <button type="button" (click)="editing=undefined">Cancel</button>
            </div>
          </form>
        }
        @for (m of data.items; track m.id) {
          <section class="note">
            <div class="tag">{{m.approved ? 'Saved' : 'Review'}} · {{m.category}}{{m.pinned ? ' · Pinned' : ''}}</div>
            <div class="note-text">{{m.content}}</div>
            <small>{{m.source ? 'From chat · '+m.source : 'Added by you'}} · {{(m.confidence*100).toFixed(0)}}% capture confidence</small>
            @if (m.expires_at) {<small>Expires {{m.expires_at.slice(0,10)}} UTC</small>}
            @if (m.conflict) {<div role="alert">{{m.approved?'Conflicting saved styles are withheld from chat. Edit or remove one.':'Conflicts with a saved preference. Edit or remove one before approval.'}}</div>}
            @if (m.versions.length) {
              <details><summary>Previous versions</summary>
                @for (v of m.versions; track v.revision) {<div>{{v.content}}</div>}
              </details>
            }
            <div class="actions">
              @if (removing===m.id) {
                <button class="danger" (click)="remove(m)">Confirm removal</button>
                <button (click)="removing=''">Cancel</button>
              } @else {
                @if (!m.approved) {<button class="primary" [disabled]="m.conflict" (click)="approve(m)">Approve</button>}
                <button (click)="edit(m)">Edit</button>
                <button (click)="removing=m.id">{{m.approved ? 'Delete' : 'Reject'}}</button>
              }
            </div>
          </section>
        } @empty {
          <p>{{busy ? 'Loading…' : 'No memories yet. Add one or try “I prefer short answers” in a saved chat.'}}</p>
        }
        <small>Try “I prefer short answers” or “Je préfère les réponses courtes”. Equivalent styles share one note. Deleting its source chat removes it. Embeddings use {{data.encoder}} on demand.</small>
      </fieldset>
    </dialog>`
})
export class MemoryCenter {
  @Output() changed = new EventEmitter<void>();
  @ViewChild('panel') panel!: ElementRef<HTMLDialogElement>;
  change=inject(ChangeDetectorRef);
  categories=['semantic','project','procedural','episodic'];
  descriptions:Record<string,string>={
    strict:'Review every detected preference or project note before use.',
    manual:'Only add notes here. Existing approved notes are still used.',
    balanced:'Only five exact English answer styles can be saved automatically. French suggestions always require review.'
  };
  data:Overview={items:[],policy:'strict',encoder:'local'};
  pending=0;
  busy=false;
  error='';
  editing?:Partial<Memory>;
  removing='';
  content='';
  category='semantic';
  pinned=false;
  days='';
  reset() {
    this.editing=undefined;
    this.content='';
    this.removing='';
    this.error='';
    this.data.items=[];
  }
  open() { this.panel.nativeElement.showModal(); void this.run(); }
  async count() {
    try {
      const r=await fetch('/api/v1/memories/count',{headers:{'X-Aether':'local'},cache:'no-store'});
      if (r.ok) this.pending=(await r.json()).pending;
    } catch { this.pending=0; }
    this.change.markForCheck();
  }
  async run(method='GET',path='',body?:object) {
    if(this.busy) return;
    this.busy=true;
    this.error='';
    const url='/api/v1/memories';
    const headers={'X-Aether':'local','Content-Type':'application/json'};
    try {
      if(method!=='GET') {
        const r=await fetch(url+path,{method,headers,body:JSON.stringify(body)});
        if(!r.ok) {
          const message=(await r.json()).detail;
          throw Error(typeof message==='string'?message:'Review the memory fields.');
        }
        this.changed.emit();
        this.reset();
      }
      const r=await fetch(url,{headers,cache:'no-store'});
      if(!r.ok) throw Error('Memory unavailable');
      this.data=await r.json();
      this.pending=this.data.items.filter(m=>!m.approved).length;
    } catch(e) { this.error=String(e); this.panel.nativeElement.scrollTop=0; }
    finally { this.busy=false; this.change.markForCheck(); }
  }
  setPolicy(policy:string) { void this.run('PUT','/policy',{policy}); }
  edit(item?:Memory) {
    this.editing=item || {};
    this.content=item?.content || '';
    this.category=item?.category || 'semantic';
    this.pinned=item?.pinned || false;
    this.days=item?'keep':'';
    this.panel.nativeElement.scrollTop=0;
  }
  save() {
    const m=this.editing;
    const body={content:this.content.trim(),category:this.category,pinned:this.pinned,
      days:this.days && this.days!=='keep' ? Number(this.days) : null};
    if(m?.id) void this.run('PUT','/'+m.id,{...body,revision:m.revision,approved:true,reset_expiry:this.days!=='keep'});
    else void this.run('POST','',body);
  }
  approve(m:Memory) {
    void this.run('PUT','/'+m.id,{content:m.content,category:m.category,pinned:m.pinned,
      revision:m.revision,approved:true});
  }
  remove(m:Memory) { void this.run('DELETE','/'+m.id,{revision:m.revision}); }
  download() {
    const a=document.createElement('a');
    a.download='aether-memories-'+new Date().toISOString().slice(0,10)+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'aether-memories-v1',...this.data},null,2)],{type:'application/json'}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
}
