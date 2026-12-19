import {ChangeDetectorRef, Component, ElementRef, ViewChild, inject} from '@angular/core';
import {askDocuments, eligible, Evidence, readDocument, Source} from './documents';
import {Icon} from './visuals';

type Entry={id:string;name:string;saved:string;indexed:boolean};
type Result={name:string;part:number;excerpt:string};

@Component({
  selector:'document-library', standalone:true, imports:[Icon],
  styles:[`
    .snapshot{max-height:180px;overflow:auto;white-space:pre-wrap}
    .row{padding:10px 0;border-bottom:1px solid var(--edge);overflow-wrap:anywhere}
    select{max-width:100%}
    input[type=checkbox]{accent-color:var(--accent)}
  `],
  template:`
    <dialog #panel aria-label="Document library" class="finder" (cancel)="writing && $event.preventDefault()" (close)="!panel.open && reset()">
      <div class="title">Document library<button class="icon" title="Close library" [disabled]="writing" (click)="panel.close()"><ae-icon name="close"/></button></div>
      <p>Saved snapshots are shared with everyone using this local app. They stay in Docker after reload or Clear access. Changes on disk do not sync.</p>
      @if (draft) {
        <div class="selection">
          <strong>{{draft.name}}</strong>
          <small>Review the extracted text. Only this text and the file name will be saved, plus optional embeddings. Extraction stops at 32,000 characters or 15 PDF pages.</small>
          <p class="snapshot">{{draft.content}}</p>
          <label><input type="checkbox" [disabled]="busy" [checked]="index" (change)="index=!index"> Create local embeddings for semantic search</label>
        </div>
        <div class="actions">
          <button [disabled]="busy" (click)="draft=undefined;message=''">Cancel</button>
          <button [disabled]="busy" class="primary" (click)="save()">Save snapshot</button>
        </div>
      } @else {
        <input hidden #picker type="file" [disabled]="busy" accept=".txt,.md,.csv,.pdf,.docx" (change)="prepare(picker)">
        <div class="actions">
          <button [disabled]="busy" class="primary" (click)="picker.click()">Add document</button>
          <button [disabled]="busy" (click)="refresh()">Refresh library</button>
        </div>
        @if (entries.length) {
          <form (submit)="$event.preventDefault();search(false)">
            <div class="find-query">
              <input #field type="search" aria-label="Library question" placeholder="Search or ask a question…" [value]="query" maxlength="300" [disabled]="busy" (input)="query=field.value;clearResults()">
            </div>
            <div class="find-modes">
              <select aria-label="Search scope" [value]="scope" [disabled]="busy" (change)="scope=$any($event.target).value;semantic=false;clearResults()">
                <option value="">All saved documents</option>
                @for (entry of entries; track entry.id) {<option [value]="entry.id">{{entry.name}}</option>}
              </select>
              @if (hasVectors) {
                <label><input type="checkbox" [checked]="semantic" [disabled]="busy" (change)="semantic=!semantic;clearResults()"> Compare by meaning</label>
              }
            </div>
            <div class="actions">
              <button type="submit" [disabled]="busy || !query.trim()">Search library</button>
              <button type="button" class="primary" [disabled]="busy || !query.trim()" (click)="search(true)">Ask library</button>
            </div>
            <small>Ask sends up to four saved passages to the local chat model. Questions and answers stay out of chat history.</small>
          </form>
        }
      }
      <div role="status" class="find-status">{{message}}</div>
      @for (point of answers; track point) {
        <article class="hit">
          <strong>{{point.answer}}</strong>
          <details>
            <summary>{{point.passage.doc.path}} · Passage {{point.passage.part}}</summary>
            <p>{{point.passage.excerpt.slice(0,point.passage.excerpt.indexOf(point.quote))}}<mark>{{point.quote}}</mark>{{point.passage.excerpt.slice(point.passage.excerpt.indexOf(point.quote)+point.quote.length)}}</p>
          </details>
        </article>
      }
      @for (hit of matches; track hit) {
        <article class="hit"><strong>{{hit.doc.path}} · Passage {{hit.part}}</strong><p>{{hit.excerpt}}</p></article>
      }
      @if (!draft && entries.length) {
        <h3>Saved documents · {{entries.length}} / 100</h3>
        @for (entry of entries; track entry.id) {
          <div class="row">
            <strong>{{entry.name}}</strong>
            <small>{{date(entry.saved)}} · {{entry.indexed?'Text and embeddings':'Text search'}}</small>
            @if (removing===entry.id) {
              <small>Remove this saved text and its embeddings? The original file stays on disk.</small>
              <button [disabled]="busy" (click)="removing=''">Cancel</button>
              <button [disabled]="busy" (click)="remove(entry)">Confirm removal</button>
            } @else {
              <button [disabled]="busy" (click)="removing=entry.id">Remove snapshot</button>
            }
          </div>
        }
      }
    </dialog>
  `
})
export class DocumentLibrary {
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  private cd=inject(ChangeDetectorRef);
  private controller?:AbortController;
  entries:Entry[]=[];
  draft?:{name:string;content:string};
  index=false;
  semantic=false;
  writing=false;
  scope='';
  query='';
  message='';
  removing='';
  matches:Source[]=[];
  answers:Evidence[]=[];
  get busy(){return !!this.controller;}
  get hasVectors(){return this.entries.some(e=>e.indexed && (!this.scope || e.id===this.scope));}
  date(value:string){return new Date(value).toLocaleString();}

  open(query='',ask=false){
    this.reset();
    this.query=query;
    this.panel.nativeElement.showModal();
    this.run('Loading library…',async signal=>{
      await this.list(signal);
      this.message=this.entries.length?'':'No documents saved yet.';
      if(query && this.entries.length) await this.retrieve(ask,signal);
    });
  }
  clearResults(){
    this.matches=[]; this.answers=[]; this.message=''; this.removing='';
  }
  reset(){
    this.controller?.abort();
    this.controller=undefined;
    this.clearResults();
    this.entries=[]; this.draft=undefined; this.index=this.semantic=false; this.query=this.scope='';
  }
  private async run(label:string,task:(signal:AbortSignal)=>Promise<void>,writing=false){
    if(this.busy) return;
    this.clearResults();
    const controller=this.controller=new AbortController();
    this.writing=writing;
    this.message=label;
    try {await task(controller.signal);}
    catch(error) {
      if(!controller.signal.aborted) this.message=error instanceof Error?error.message:'Library unavailable.';
    } finally {
      if(controller===this.controller) {this.controller=undefined;this.writing=false;}
      this.cd.markForCheck();
    }
  }
  private async request<T>(signal:AbortSignal,path='',method='GET',body?:object):Promise<T>{
    const response=await fetch('/api/v1/library'+path,{
      method,signal,cache:'no-store',headers:{'X-Aether':'local','Content-Type':'application/json'},
      body:JSON.stringify(body)
    });
    const data=await response.json();
    signal.throwIfAborted();
    if(!response.ok) throw Error(typeof data.detail==='string'?data.detail:'Check the file name and text.');
    return data;
  }
  private async list(signal:AbortSignal){
    this.entries=await this.request<Entry[]>(signal);
    this.scope='';this.semantic=false;
  }
  refresh(){
    this.run('Loading library…',async signal=>{
      await this.list(signal);
      this.message=this.entries.length?'':'No documents saved yet.';
    });
  }
  prepare(input:HTMLInputElement){
    const file=input.files?.[0];
    input.value='';
    if(!file) return;
    this.run('Reading in this tab…',async signal=>{
      const doc=eligible(file);
      if(!doc || file.size>8*1024*1024) throw Error('Select an eligible document up to 8 MiB.');
      await readDocument(doc,signal);
      signal.throwIfAborted();
      if(!doc.text || doc.issue) throw Error('No readable text in this document.');
      this.draft={name:file.name,content:doc.text};
      this.index=false;this.message='';
    });
  }
  save(){
    this.run('Saving snapshot…',async signal=>{
      await this.request(signal,'','POST',{...this.draft,semantic:this.index});
      this.draft=undefined;
      await this.list(signal);
      this.message='Snapshot saved.';
    },true);
  }
  remove(entry:Entry){
    this.run('Removing snapshot…',async signal=>{
      await this.request(signal,'/'+entry.id,'DELETE');
      this.entries=this.entries.filter(e=>e.id!==entry.id);
      if(this.scope===entry.id) this.scope='';
      if(!this.hasVectors) this.semantic=false;
      this.message='Snapshot removed.';
    },true);
  }
  search(ask:boolean){
    this.run('Searching saved passages…',signal=>this.retrieve(ask,signal));
  }
  private async retrieve(ask:boolean,signal:AbortSignal){
      const hits=await this.request<Result[]>(signal,'/search','POST',{
        query:this.query,semantic:this.semantic,document:this.scope||null
      });
      const chunks=hits.map(h=>({doc:{path:h.name},part:h.part,excerpt:h.excerpt,score:1}));
      if(!hits.length){this.message='No matching passages.';return;}
      if(!ask){this.matches=chunks;this.message='Top matching passages';return;}
      this.message='Checking saved passages with the local model…';
      this.cd.markForCheck();
      const result=await askDocuments(chunks,this.query,signal);
      signal.throwIfAborted();
      this.answers=result;
      this.message=result.length?'Open a citation to verify the answer.':'No supported answer found.';
  }
}
