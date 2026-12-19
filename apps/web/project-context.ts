import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Output, ViewChild, inject} from '@angular/core';
import type {Project} from './workspace';

type Link={project:string;revision:number;description:boolean;items:string[];entries:string[];document:string|null;part:number};
type DocumentRef={id:string;name:string;parts:number};
export type ProjectChat={id?:string;revision?:number;project_link?:Link|null;project_title?:string|null};

async function request<T>(path:string,method='GET',body?:object):Promise<T>{
  const response=await fetch('/api/v1/'+path,{method,cache:'no-store',
    headers:{'X-Aether':'local','Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok) throw Error(response.status===409 && method==='PUT'
    ? 'Chat or source changed. Reload and review your selection.'
    : typeof data.detail==='string' ? data.detail : 'Check your selection and try again.');
  return data;
}

@Component({
  selector:'project-context',standalone:true,
  styles:[`
    dialog{width:min(94%,580px);max-height:90dvh;overflow-wrap:anywhere}
    fieldset{margin:0;padding:0;min-width:0;border:none}
    label,.buttons{display:flex;align-items:center;gap:8px;margin:10px 0}
    .buttons{flex-wrap:wrap}
    select,input[type=number]{background:var(--card);color:inherit;border:1px solid var(--edge);
      border-radius:8px;min-width:0;padding:9px;flex:1}
    input{accent-color:var(--accent)}
    pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;background:var(--wash);max-height:32dvh;overflow:auto}
    [role=alert]{color:var(--accent)}
  `],
  template:`
    <dialog #panel aria-label="Project context" class="finder" (cancel)="busy && $event.preventDefault()">
      <div class="title">Project context<button [disabled]="busy" (click)="panel.close()">Cancel</button></div>
      <p>Linked chats skip saved memory. Replies may quote sources. Saved chats are shared locally and earlier messages remain after unlinking.</p>
      @if(busy){<small>Working…</small>}
      @if(error){<p role="alert">{{error}}</p>}
      <fieldset [disabled]="busy">
        @if(projects.length){
          <label>Project<select aria-label="Project" #picker (change)="choose(picker.value)">
            <option value="">Select a project</option>
            @for(p of projects;track p.id){<option [value]="p.id" [selected]="p.id===project?.id">{{p.title}}</option>}
          </select></label>
        } @else if(!busy && !error){<p>Create a project in Personal workspace first.</p>}
        @if(project && link){
          @if(stale){<p>Project changed. Review the remaining sources before linking again.</p>}
          <small>The project title is included. Choose any additional details below.</small>
          @if(project.description){
            <label><input type="checkbox" [checked]="link.description" (change)="link.description=!link.description;preview=''">Project description</label>
          }
          @for(group of groups;track group){
            @if(project[group].length){<small>{{group==='items'?'Work items · up to 6':'Journal · up to 3'}}</small>}
            @for(row of project[group];track row.id){
              <label><input type="checkbox" [checked]="link[group].includes(row.id)"
                [disabled]="!link[group].includes(row.id) && link[group].length >= (group==='items'?6:3)"
                (change)="toggle(group,row.id)">{{row.kind}} · {{row.title}}</label>
            }
          }
          @if(documents.length){
            <label>Library snapshot<select aria-label="Library snapshot" #doc (change)="link.document=doc.value || null;link.part=1;preview=''">
              <option value="" [selected]="!link.document">None</option>
              @for(d of documents;track d.id){<option [value]="d.id" [selected]="link.document===d.id">{{d.name}}</option>}
            </select></label>
            @if(link.document){
              <label>Passage of {{parts}}<input type="number" #part min="1" [max]="parts" [value]="link.part"
                (input)="link.part=part.valueAsNumber;preview=''"></label>
            }
          }
          @if(preview){<small>Data sent with each question</small><pre>{{preview}}</pre>}
        }
        <div class="buttons">
          @if(link){
            @if(preview){<button class="primary" (click)="save(link)">Link project</button>}
            @else{<button class="primary" (click)="review()" [disabled]="!validPart">Preview context</button>}
          }
          @if(chat.project_link){<button (click)="save(null)">Unlink project</button>}
        </div>
      </fieldset>
    </dialog>
  `
})
export class ProjectContext{
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  @Output() changed=new EventEmitter<void>();
  private change=inject(ChangeDetectorRef);
  chat:ProjectChat={};
  projects:Project[]=[];
  documents:DocumentRef[]=[];
  project?:Project;
  link?:Link;
  groups=['items','entries'] as const;
  preview='';
  error='';
  busy=false;
  stale=false;
  get parts(){return this.documents.find(d=>d.id===this.link?.document)?.parts || 0;}
  get validPart(){
    const n=this.link?.part || 0;
    return !this.link?.document || (Number.isInteger(n) && n>=1 && n<=this.parts);
  }

  private async run(action:()=>Promise<void>){
    if(this.busy) return;
    this.busy=true;
    this.error='';
    try{await action();}
    catch(e){this.error=String(e);}
    finally{this.busy=false;this.change.markForCheck();}
  }
  open(chat:ProjectChat){
    this.chat=chat;
    this.projects=[];
    this.documents=[];
    this.choose('');
    this.panel.nativeElement.showModal();
    void this.run(async()=>{
      [this.projects,this.documents]=await Promise.all([
        request<Project[]>('workspace'),request<DocumentRef[]>('library')]);
      if(chat.project_link){
        this.choose(chat.project_link.project,chat.project_link);
        if(!this.project) this.error='Project unavailable. Choose another project or unlink.';
      }
    });
  }
  choose(id:string,old?:Link){
    this.preview='';
    this.error='';
    const p=this.project=this.projects.find(row=>row.id===id);
    this.stale=!!old && p?.revision!==old.revision;
    const document=this.documents.find(d=>d.id===old?.document);
    this.link=p ? {project:id,revision:p.revision,description:!!old?.description && !!p.description,
      items:old?.items.filter(key=>p.items.some(i=>i.id===key)) || [],
      entries:old?.entries.filter(key=>p.entries.some(i=>i.id===key)) || [],
      document:document?.id || null,part:document && old ? old.part : 1} : undefined;
  }
  toggle(group:'items'|'entries',id:string){
    if(!this.link) return;
    this.preview='';
    const ids=this.link[group];
    this.link[group]=ids.includes(id)?ids.filter(i=>i!==id):[...ids,id];
  }
  review(){
    void this.run(async()=>{
      const result=await request<{text:string}>('conversations/context/preview','POST',this.link);
      this.preview=result.text;
    });
  }
  save(link:Link|null){
    void this.run(async()=>{
      const chat=this.chat;
      const update=chat.id ? await request<ProjectChat>('conversations/'+chat.id+'/context','PUT',
        {revision:chat.revision,project_link:link}) : {project_link:link,project_title:link ? this.project?.title : null};
      Object.assign(chat,update);
      this.changed.emit();
      this.panel.nativeElement.close();
    });
  }
}
