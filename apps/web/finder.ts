import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Output, ViewChild, inject} from '@angular/core';
import {DocumentFile, Match, Proposal, eligible, maxBytes, selectDocuments, organize, rank, readDocument, rerank} from './documents';
import {Icon} from './visuals';
import {DocumentLibrary} from './library';
import {Evidence, askDocuments, folderReport, passages} from './documents';

@Component({
  selector:'file-finder',
  standalone:true,
  imports:[Icon,DocumentLibrary],
  template:`
    <dialog #panel aria-label="Find files" class="finder" (close)="!panel.open && cancel()">
      <div class="title">Find files<button class="icon" title="Close file finder" (click)="panel.close()"><ae-icon name="close"/></button></div>
      <p>Search a folder or individual documents. AETHER can only read your selection and cannot modify it.</p>
      @if (pendingGroup) { <p>Choose files to preview grouping by {{pendingGroup}}. No files will move.</p> }
      @if (reportMode) {
        <p>Choose files for a report using only names, paths and sizes in this tab. Naming a folder gives no access.</p>
        @if (pendingReport && docs.length) { <p>Choose a new selection to replace the previous one, or close to keep it.</p> }
      }
      <input #folder hidden type="file" webkitdirectory multiple (change)="choose(folder)">
      <input #files hidden type="file" multiple accept=".md,.txt,.csv,.pdf,.docx" (change)="choose(files)">
      <div class="actions">
        <button class="primary pick-folder" [disabled]="busy" (click)="folder.click()"><ae-icon name="folder"/>Choose folder</button>
        <button [disabled]="busy" (click)="files.click()">Choose files</button>
        <button [disabled]="busy" (click)="library.open()">Document library</button>
        @if (docs.length) { <button (click)="clear()">Clear selection</button> }
        @else { <button (click)="demo()">Try sample files</button> }
      </div>
      <div class="selection">
        @if (docs.length) {
          <strong>{{sample?'Sample documents':root}} · {{docs.length}} selected</strong>
          <small>Closing keeps files in this tab. Clear selection or reload to release them. Saved library snapshots and Docker mounts stay in place.</small>
          @if (!pendingReport) {
          <details [open]="reportMode">
            <summary>Folder report · selected files only</summary>
            <p>{{report.bytes.toLocaleString()}} bytes selected. Possible duplicate groups · {{report.possible.length}}</p>
            @if (report.possible.length) {
              <small>Same name and size only. Contents may differ. Check the originals before deleting anything.</small>
              @for (group of report.possible; track group; let i=$index) {
                <strong>Group {{i+1}} · {{group[0].file.size.toLocaleString()}} bytes each</strong>
                @for (doc of group; track doc) { <div>{{doc.path}}</div> }
              }
            }
            <p>Largest files first</p>
            @for (doc of report.rows; track doc) {
              <div>{{doc.path}} · {{doc.file.size.toLocaleString()}} bytes</div>
            }
          </details>
          }
          <details>
            <summary>Review selection</summary>
            @for (doc of docs; track doc) {
              <div><span>{{doc.path}}</span><button [disabled]="busy" title="Exclude file" class="icon" (click)="exclude(doc)"><ae-icon name="close"/></button></div>
            }
          </details>
        } @else { <small>No files selected in this tab. PDF, DOCX, Markdown, TXT and CSV are supported.</small> }
        @if (skipped.filtered) { <small>{{skipped.filtered}} skipped by privacy and path filters.</small> }
        @if (skipped.unsupported) { <small>{{skipped.unsupported}} skipped for unsupported file types.</small> }
        @if (skipped.unchecked) { <small>{{skipped.unchecked}} unchecked after the 100-file limit.</small> }
      </div>
      @if (!pendingReport) {
      @if (docs.length) {
        <div class="switcher">
          <button [attr.aria-pressed]="!preview" (click)="preview=false">Find files</button>
          <button [attr.aria-pressed]="preview" [disabled]="busy" (click)="preview=true;plan()">Organize preview</button>
        </div>
      }
      @if (preview) {
        <div class="find-modes">
          <select aria-label="Group files by" [value]="group" (change)="group=$any($event.target).value;plan()">
            <option value="format">By document type</option>
            <option value="year">By year modified (UTC)</option>
          </select>
          <button class="primary" (click)="download()">Export plan</button>
        </div>
        <small>Preview only. No files will move. Conflicts are checked within the selection only. Individual files use a shared destination.</small>
        <div class="find-status">{{changes}} proposed {{changes===1?'move':'moves'}} · {{conflicts}} {{conflicts===1?'conflict':'conflicts'}}</div>
        @for (step of steps; track step) {
          <div class="hit">
            <small>{{step.from}}</small>
            <strong>{{step.from===step.to?'Already organized':'To '+step.to}}</strong>
            @if (step.conflict) {<div class="collision">Name conflict · review required</div>}
          </div>
        }
      } @else {
      <form (submit)="$event.preventDefault();search()">
        <div class="find-query">
          <input #field type="search" [attr.aria-label]="asking?'Document question':'File description'" maxlength="300" [value]="query" [disabled]="busy" (input)="query=field.value;reset()" [placeholder]="asking?'Ask about your documents…':'Describe the file you remember…'">
          @if (!busy) { <button type="submit" class="primary" [disabled]="!docs.length || !query.trim()">{{asking?'Ask':'Search'}}</button> }
          @else { <button type="button" (click)="cancel()">Stop</button> }
        </div>
        <div class="find-modes">
          <select aria-label="Search method" [disabled]="busy" [value]="method" (change)="method=$any($event.target).value;reset()">
            <option value="name">File names</option><option value="text">Names + contents</option><option value="meaning">Meaning + text</option>
            <option value="ask">Ask documents</option>
          </select>
          <select aria-label="File type" [disabled]="busy" [value]="type" (change)="type=$any($event.target).value;reset()">
            <option value="">All formats</option>
            @for (ext of types; track ext) { <option [value]="ext">{{ext.toUpperCase()}}</option> }
          </select>
          <select aria-label="Modified" [disabled]="busy" [value]="age" (change)="age=$any($event.target).value;reset()">
            <option value="">Any date</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="365">Last 365 days</option>
          </select>
        </div>
        @if (asking) {
          <label><input type="checkbox" [checked]="semantic" [disabled]="busy" (change)="semantic=!semantic;reset()"> Compare by meaning first</label>
          <small>Sends your question and up to four passages to the local chat model. No chat or memory writes. {{semantic?'The local embedding model also receives up to 12 names and excerpts.':''}}</small>
        } @else {
          <small>{{method==='meaning'?'Sends the query and up to 12 names and text excerpts to the local embedding model. No chat or memory writes.':method==='name'?'Checks names and relative paths only, in this tab.':'Reads text in this tab only. Up to 32,000 characters or 15 PDF pages per document.'}}</small>
        }
      </form>
      <div class="find-status" role="status">{{status}}</div>
      @if (!sample && (hits.length || evidence.length)) {
        <small>To file a document, select the original again in the connected organizer folder. Check the file before approving a move.</small>
        <button type="button" (click)="panel.close();organizeOriginal.emit()">Open organizer separately</button>
      }
      @for (point of evidence; track point; let i=$index) {
        <article class="hit">
          @if (point.conflict) { <small>Possible conflict · Compare the cited values</small> }
          <strong>{{point.answer}}</strong>
          <details>
            <summary>[{{i+1}}] {{point.passage.doc.path}} · Passage {{point.passage.part}}</summary>
            <p>{{point.passage.excerpt.slice(0,point.passage.excerpt.indexOf(point.quote))}}<mark>{{point.quote}}</mark>{{point.passage.excerpt.slice(point.passage.excerpt.indexOf(point.quote)+point.quote.length)}}</p>
          </details>
        </article>
      }
      @for (hit of hits; track hit.doc) {
        <div class="hit">
          <div class="hit-head"><strong>{{hit.doc.file.name}}</strong>
          <button title="Copy relative path" class="icon" (click)="copy(hit)"><ae-icon [name]="copied===hit?'check':'copy'"/></button></div>
          <small>{{hit.doc.path}} · {{size(hit.doc)}} · {{date(hit.doc)}}</small>
          @if (hit.excerpt) { <div class="excerpt">{{hit.excerpt.slice(0,320)}}{{hit.excerpt.length>320?'…':''}}</div> }
          @if (hit.doc.issue && method!=='name') { <small>{{hit.doc.issue}} · name only</small> }
        </div>
      }
      }
      }
    </dialog>
    <document-library #library/>`
})
export class FileFinder {
  @Output() organizeOriginal=new EventEmitter<void>();
  reportMode=false;
  pendingReport=false;
  report=folderReport([]);
  private selection:DocumentFile[]=[];
  get docs(){return this.selection;}
  set docs(files:DocumentFile[]){
    this.selection=files;
    this.report=folderReport(files);
  }
  openReport(choose:boolean) {
    this.open('');
    this.method='name';
    this.reportMode=true;
    this.pendingReport=choose || !this.docs.length;
  }
  @ViewChild(DocumentLibrary) library!:DocumentLibrary;
  pendingGroup?:'year'|'format';
  @ViewChild('panel') panel!: ElementRef<HTMLDialogElement>;
  @ViewChild('field') field!: ElementRef<HTMLInputElement>;
  change=inject(ChangeDetectorRef);
  types=['pdf','docx','md','txt','csv'];
  hits:Match[]=[];
  evidence:Evidence[]=[];
  semantic=false;
  get asking() {return this.method==='ask';}
  copied?:Match;
  query='';
  method='text';
  type='';
  age='';
  status='';
  skipped=selectDocuments([]).skipped;
  sample=false;
  root='';
  controller?:AbortController;
  group='format';
  preview=false;
  steps:Proposal[]=[];
  changes=0;
  conflicts=0;
  plan() {
    this.steps=organize(this.docs,this.group==='year');
    this.changes=this.steps.filter(s=>s.from!==s.to && !s.conflict).length;
    this.conflicts=this.steps.filter(s=>s.conflict).length;
  }
  download() {
    const link=document.createElement('a');
    const blob=new Blob([JSON.stringify({format:'aether-plan-v1',group:this.group,steps:this.steps},null,2)],{type:'application/json'});
    link.href=URL.createObjectURL(blob);
    link.download='aether-file-plan-'+new Date().toISOString().slice(0,10)+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  get busy() { return !!this.controller; }
  find(query:string) {
    if(this.method!=='name') this.method='text';
    this.type=this.age='';
    this.open(query);
    if(this.docs.length && query) void this.search();
  }
  previewGroup(group:'year'|'format',choose=false) {
    this.open('');
    if(choose || !this.docs.length) {this.pendingGroup=group;return;}
    this.applyGroup(group);
  }
  private applyGroup(group?:'year'|'format') {
    if(!group || !this.docs.length) return;
    this.group=group;
    this.preview=true;
    this.plan();
  }
  open(query?:string) {
    if(query!==undefined) { this.preview=false; if(this.asking) this.method='text'; this.reset(); this.query=query.slice(0,300); }
    this.panel.nativeElement.showModal();
    this.field?.nativeElement.focus();
  }
  reset() { this.hits=[]; this.evidence=[]; this.copied=undefined; this.status=''; }
  cancel() {
    this.reportMode=this.pendingReport=false;
    this.pendingGroup=undefined;
    this.controller?.abort();
    this.controller=undefined;
    this.reset();
  }
  clear() {
    this.cancel();
    this.docs=[]; this.root=''; this.skipped=selectDocuments([]).skipped; this.query=''; this.sample=false;
    this.type=''; this.age=''; this.method='text';
    this.semantic=false;
    this.preview=false; this.steps=[]; this.group='format';
  }
  exclude(doc:DocumentFile) {
    this.docs=this.docs.filter(item=>item!==doc);
    this.reset();
    if(!this.docs.length) this.clear();
    else this.plan();
  }
  choose(input:HTMLInputElement) {
    if (!input.files?.length) return;
    const report=this.reportMode;
    const group=this.pendingGroup;
    const query=this.sample?'':this.query;
    const namesOnly=this.method==='name';
    this.clear(); this.query=query;
    this.reportMode=report;
    this.pendingReport=report;
    if(namesOnly) this.method='name';
    const {docs,skipped}=selectDocuments(input.files);
    this.docs=docs;
    this.skipped=skipped;
    if(this.docs.length) this.pendingReport=false;
    this.root=docs[0]?.file.webkitRelativePath.split('/')[0] || 'Selected documents';
    input.value='';
    this.applyGroup(group);
  }
  demo() {
    if(this.reportMode) {
      this.clear();
      this.sample=this.reportMode=true;
      this.method='name';
      this.docs=['Draft','Archive'].map((folder,i)=>({
        ...eligible(new File([i?'bravo':'alpha'],'notes.txt'))!,path:folder+'/notes.txt'
      }));
      return;
    }
    const group=this.pendingGroup;
    this.clear();
    this.sample=true;
    this.preview=false;
    this.query='Find my notes about the solar panels';
    this.docs=[
      new File(['Compare rooftop solar panels and battery storage for the cabin.'],'cabin-plan.md'),
      new File(['Tomatoes and basil need regular watering.'],'garden.txt'),
      new File(['route,days\nCoastal trail,3'],'weekend.csv')
    ].map(file=>eligible(file)!);
    if(group) this.applyGroup(group);
    else void this.search();
  }
  size(doc:DocumentFile) { return Math.ceil(doc.file.size/1024)+' KiB'; }
  date(doc:DocumentFile) { return new Date(doc.file.lastModified).toLocaleDateString(); }
  async copy(hit:Match) {
    try { await navigator.clipboard.writeText(hit.doc.path); this.copied=hit; }
    catch { this.status='Clipboard unavailable. Select the relative path to copy it.'; }
    this.change.markForCheck();
  }
  async search() {
    if(this.busy || !this.query.trim() || !this.docs.length) return;
    this.reset();
    const controller=this.controller=new AbortController();
    const cutoff=Date.now()-Number(this.age)*86400000;
    const docs=this.docs.filter(d=>(!this.type || d.type===this.type) &&
      (!this.age || d.file.lastModified>=cutoff));
    let bytes=0, unreadable=0;
    try {
      if(this.method!=='name') {
        for(const [index,doc] of docs.entries()) {
          if(doc.file.size>8*1024*1024 || bytes+doc.file.size>maxBytes) {
            doc.issue='Size limit';
            doc.text=undefined;
          } else {
            bytes+=doc.file.size;
            if(doc.text===undefined) {
              doc.issue=undefined;
              this.status='Reading '+(index+1)+' of '+docs.length+'…';
              this.change.markForCheck();
              await readDocument(doc,controller.signal);
            }
          }
          if(doc.issue) unreadable++;
        }
      }
      if(this.asking) {
        const chunks=passages(docs,this.query);
        let note=unreadable?' Skipped '+unreadable+' unreadable files.':'';
        if(this.semantic && chunks.length) {
          this.status='Comparing local embeddings…';
          this.change.markForCheck();
          try { await rerank(chunks,this.query,controller.signal); }
          catch { note+=' Semantic search unavailable. Used text matches.'; }
        }
        controller.signal.throwIfAborted();
        this.status='Checking passages with the local model…';
        this.change.markForCheck();
        const result=await askDocuments(chunks,this.query,controller.signal);
        controller.signal.throwIfAborted();
        this.evidence=result;
        this.status=(result.length?'Open each citation to check the answer against the source.':
          'No supported answer found. Try specific words from the document.')+note;
        return;
      }
      const ranked=rank(docs,this.query,this.method!=='name');
      let extra='';
      if(this.method==='meaning' && ranked.length) {
        this.status='Comparing local embeddings…';
        this.change.markForCheck();
        try {
          await rerank(ranked,this.query,controller.signal);
          extra=' Compared '+Math.min(12,ranked.length)+' by meaning.';
        } catch { extra=' Semantic search unavailable. Showing text matches.'; }
      }
      controller.signal.throwIfAborted();
      this.hits=ranked.filter(m=>m.score>0);
      this.status=this.hits.length+(this.hits.length===1?' match in ':' matches in ')+
        docs.length+(docs.length===1?' file.':' files.')+extra+
        (unreadable?' '+unreadable+' searched by name only.':'');
    } catch { if(!controller.signal.aborted) this.status=this.asking?'Local model busy or unavailable. Try again later.':'Search failed. Try selecting the files again.'; }
    finally {
      if(controller===this.controller) this.controller=undefined;
      this.change.markForCheck();
    }
  }
}
