import {ChangeDetectorRef, Component, ElementRef, ViewChild, inject} from '@angular/core';
import {askDocuments, eligible, Evidence, readDocument, Source} from './documents';
import {Icon} from './visuals';
import {phrases, planResearch, runResearch, Step} from './research';

type Entry={id:string;name:string;saved:string;indexed:boolean};
type Result={name:string;part:number;excerpt:string};

@Component({
  selector:'document-library', standalone:true, imports:[Icon],
  styles:[`
    .snapshot{max-height:180px;overflow:auto;white-space:pre-wrap}
    .row{padding:10px 0;border-bottom:1px solid var(--edge);overflow-wrap:anywhere}
    select{max-width:100%}
    input[type=checkbox]{accent-color:var(--accent)}
    .phrase{display:flex;align-items:center;gap:8px;margin:10px 0}
    .phrase input{min-width:0;flex:1;background:var(--card);border:1px solid var(--edge);
      border-radius:10px;color:inherit;padding:10px;font:inherit}
    .trace{margin:8px 0;overflow-wrap:anywhere}
  `],
  template:`
    <dialog #panel aria-label="Document library" class="finder" (cancel)="writing && $event.preventDefault()" (close)="!panel.open && reset()">
      <div class="title">Document library<button class="icon" title="Close library" [disabled]="writing" (click)="panel.close()"><ae-icon name="close"/></button></div>
      <p>There is no login. Anyone with local API access can read saved snapshots. AETHER stores them in Docker without encryption, even after reload or Clear selection. Changes on disk do not sync.</p>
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
              <button type="button" [disabled]="busy || !query.trim()" (click)="plan()">Plan research</button>
            </div>
            <small>Ask sends up to four saved passages to the local chat model. Questions and answers stay out of chat history.</small>
            <small>Search favors different documents. Choose one snapshot to see more of its passages. Plan research uses the question alone to suggest up to three text searches for review.</small>
          </form>
          @if (searches.length && !finished) {
            <div class="selection">
              <strong>Review research plan</strong>
              <small>Text searches only · {{scopeName}} · Up to four passages go to the local answer model.</small>
              @for (phrase of searches; track $index; let i=$index) {
                <label class="phrase">{{i+1}}
                  <input [attr.aria-label]="'Search phrase '+(i+1)" maxlength="120" [disabled]="busy"
                    [value]="phrase" (input)="searches[i]=$any($event.target).value">
                  <button class="icon" [disabled]="busy || searches.length===1" title="Remove phrase" (click)="searches.splice(i,1)"><ae-icon name="close"/></button>
                </label>
              }
              @if (!busy) {
                <div class="actions">
                  <button [disabled]="searches.length>=3" (click)="searches.push('')">Add phrase</button>
                  <button (click)="clearResults()">Discard plan</button>
                  <button class="primary" [disabled]="!canResearch" (click)="execute()">Run research</button>
                </div>
              }
            </div>
          }
          @if (researching && busy) {<button (click)="stopResearch()">Stop research</button>}
          @if (trace.length) {
            <div class="trace">
              @for (step of trace; track $index) {
                <small>{{step.label}} · {{step.result}} · {{step.ms}} ms</small>
              }
            </div>
          }
        }
      }
      <div role="status" class="find-status">{{message}}</div>
      @for (point of answers; track point) {
        <article class="hit">
          @if (point.conflict) { <small>Possible conflict · Compare the cited values</small> }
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
  searches:string[]=[];
  trace:Step[]=[];
  researching=false;
  finished=false;
  get canResearch(){return phrases(this.searches).length===this.searches.length;}
  get scopeName(){return this.entries.find(e=>e.id===this.scope)?.name || 'All saved documents';}
  get busy(){return !!this.controller;}
  get hasVectors(){return this.entries.some(e=>e.indexed && (!this.scope || e.id===this.scope));}
  date(value:string){return new Date(value).toLocaleString();}

  open(query='',ask=false,research=false){
    this.reset();
    this.query=query;
    this.panel.nativeElement.showModal();
    this.run('Loading library…',async signal=>{
      await this.list(signal);
      this.message=this.entries.length?'':'No documents saved yet.';
      if(query && this.entries.length) {
        if(research) await this.preparePlan(signal);
        else await this.retrieve(ask,signal);
      }
    });
  }
  clearResults(){
    this.searches=[]; this.trace=[]; this.researching=false; this.finished=false;
    this.matches=[]; this.answers=[]; this.message=''; this.removing='';
  }
  reset(){
    this.controller?.abort();
    this.controller=undefined;
    this.clearResults();
    this.entries=[]; this.draft=undefined; this.index=this.semantic=false; this.query=this.scope='';
  }
  private async run(label:string,task:(signal:AbortSignal)=>Promise<void>,writing=false,resume=false){
    if(this.busy) return;
    if(!resume) this.clearResults();
    const controller=this.controller=new AbortController();
    this.writing=writing;
    this.message=label;
    try {await task(controller.signal);}
    catch(error) {
      if(!controller.signal.aborted) this.message=error instanceof DOMException && error.name==='TimeoutError'?
        'Research timed out.':error instanceof Error?error.message:'Library unavailable.';
    } finally {
      if(controller===this.controller) {this.controller=undefined;this.writing=false;this.researching=false;}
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
  stopResearch(){
    if(!this.researching) return;
    this.controller?.abort();
    this.message='Research stopped. No further steps will run.';
  }
  plan(){
    this.run('Planning research…',signal=>this.preparePlan(signal));
  }
  private async preparePlan(signal:AbortSignal){
    this.researching=true;
    this.message='Planning research…';
    this.cd.markForCheck();
    const start=performance.now();
    const plan=await planResearch(this.query,AbortSignal.any([signal,AbortSignal.timeout(220000)]));
    signal.throwIfAborted();
    this.searches=plan.searches;
    this.trace=[{label:'Plan',result:'Ready for review',ms:Math.round(performance.now()-start)}];
    this.message='Edit the phrases before running. Keep each one distinct.';
  }
  execute(){
    if(!this.canResearch || !this.searches.length || this.finished) return;
    const input={question:this.query,searches:[...this.searches],document:this.scope||null};
    this.run('Starting research…',async signal=>{
      this.researching=true;
      this.trace=this.trace.slice(0,1);
      const result=await runResearch(input,AbortSignal.any([signal,AbortSignal.timeout(250000)]),(label,step)=>{
        this.message=label;
        if(step) this.trace.push(step);
        this.cd.markForCheck();
      });
      signal.throwIfAborted();
      this.finished=true;
      this.answers=result.answers;
      if(!this.answers.length) this.matches=result.sources;
      this.message=this.answers.length?'Open each citation to check the answer.':
        this.matches.length?'No supported answer. Review the matching passages below.':'No matching passages. No answer requested.';
    },false,true);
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
