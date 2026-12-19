import {ChangeDetectorRef, Component, ElementRef, EventEmitter, Output, ViewChild, inject} from '@angular/core';
import {Icon} from './visuals';
import {Approval, PersonalPlanner} from './planner';
import {localDate, reviewProjects} from './review';

type Details={title:string;description:string};
type Fields=Details & {
  kind:'task'|'goal'|'milestone';
  priority:'high'|'normal'|'low';
  due:string|null;
  status:'todo'|'active'|'done';
};
export type Item=Fields & {id:string;updated_at:string};
type JournalFields=Details & {kind:'note'|'idea'|'decision';alternatives:string;choice:string};
type Entry=JournalFields & {id:string;created:string};
export type Project=Details & {id:string;revision:number;items:Item[];entries:Entry[]};
type Draft={project?:Project;item?:Item;entry?:Entry;fields:Details|Fields|JournalFields};
type Row={project:Project;item:Item};
const priority={high:0,normal:1,low:2};
const states={todo:'To do',active:'In progress',done:'Done'};

@Component({
  selector:'personal-workspace',standalone:true,imports:[Icon,PersonalPlanner],
  styles:[`
    dialog{width:min(94%,720px);max-height:90dvh;overflow-wrap:anywhere;overscroll-behavior:contain}
    .bar,.entry,.summary{display:flex;align-items:center;gap:8px}
    .bar{flex-wrap:wrap;margin:12px 0}
    .bar select{flex:1;min-width:120px;max-width:100%}
    .primary{background:var(--wash);color:var(--accent)}
    .overview{border-radius:16px;background:var(--soft);border:1px solid var(--edge);padding:16px;margin:12px 0}
    .summary{justify-content:space-between}
    .summary strong{font-size:18px}
    .summary b{color:var(--accent)}
    .review-link{width:100%;justify-content:space-between;text-align:left;white-space:normal}
    .review-link span{min-width:0;overflow-wrap:anywhere}
    .review-link b{flex:none}
    .track{height:6px;margin:12px 0 6px}
    .entry{border-bottom:1px solid var(--edge);padding:12px 0}
    .content{flex:1;min-width:0}
    .content strong,small{display:block}
    .copy{white-space:pre-wrap;color:var(--muted);margin:8px 0;font-size:13px}
    .done{text-decoration:line-through;color:var(--muted)}
    .urgent{color:var(--accent);font-weight:700}
    .check{width:24px;height:24px;border:1px solid var(--muted);border-radius:50%;padding:2px;flex:none}
    .check[aria-pressed=true]{color:var(--green);border-color:var(--green)}
    label{display:block;margin:10px 0;flex:1}
    select,input,textarea{display:block;background:var(--base);padding:9px 10px;border:1px solid var(--edge);
      border-radius:9px;font:inherit;width:100%;margin:5px 0;color:inherit;min-width:0}
    textarea{resize:vertical;min-height:84px;field-sizing:fixed}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
    .danger{color:#e27783;margin-left:auto}
    .note{color:var(--muted);font-size:12px;margin:12px 0}
    @media(max-width:500px){
      dialog{padding:14px}
      .grid{gap:0}
      .bar select{flex-basis:100%}
      button{font-size:12px;padding:8px}
    }
  `],
  template:`
  <dialog #panel aria-label="Personal workspace" (cancel)="busy && $event.preventDefault()" (close)="!panel.open && resetPlanner()">
    <div class="title">Personal workspace
      <button class="icon" title="Close workspace" [disabled]="busy" (click)="panel.close()"><ae-icon name="close"/></button>
    </div>
    @if (planning) {
      <personal-planner [projects]="projects" [selected]="todayView?'':selected" [today]="today" [saving]="busy"
        (leave)="planning=false;message=''" (apply)="applyPlan($event)"/>
    } @else if (draft; as d) {
      <form (submit)="$event.preventDefault();save()">
        <h3>{{editing?'Edit':'New'}} {{entity}}</h3>
        @if (fields || journalFields) { <small>{{d.project?.title}}</small> }
        <label>Title<input required maxlength="120" [disabled]="busy" [value]="d.fields.title" (input)="d.fields.title=$any($event.target).value"></label>
        @if (journalFields; as j) {
          @if (j.kind==='decision') {
            <label>Options considered<textarea required maxlength="2000" [disabled]="busy" [value]="j.alternatives" (input)="j.alternatives=$any($event.target).value"></textarea></label>
            <label>Chosen option<input required maxlength="500" [disabled]="busy" [value]="j.choice" (input)="j.choice=$any($event.target).value"></label>
          }
        }
        <label>{{entity==='decision'?'Rationale':'Description'}}<textarea maxlength="2000" [required]="entity==='decision'" [disabled]="busy" [value]="d.fields.description" (input)="d.fields.description=$any($event.target).value"></textarea></label>
        @if (fields; as f) {
          <div class="grid">
            <label>Type<select aria-label="Type" [disabled]="busy" (change)="f.kind=$any($event.target).value">
              @for (kind of ['task','milestone','goal']; track kind) {<option [value]="kind" [selected]="kind===f.kind">{{kind}}</option>}
            </select></label>
            <label>Priority<select aria-label="Priority" [disabled]="busy" (change)="f.priority=$any($event.target).value">
              @for (level of ['high','normal','low']; track level) {<option [value]="level" [selected]="level===f.priority">{{level}}</option>}
            </select></label>
            <label>Status<select aria-label="Status" [disabled]="busy" (change)="f.status=$any($event.target).value">
              @for (s of statuses; track s) {<option [value]="s" [selected]="s===f.status">{{states[s]}}</option>}
            </select></label>
            <label>Due date<input type="date" min="0001-01-01" max="9999-12-31" [disabled]="busy" [value]="f.due||''" (input)="f.due=$any($event.target).value||null"></label>
          </div>
        }
        @if (confirming) {
          <div class="overview">Delete {{d.item?.title || d.entry?.title || d.project?.title}}@if (!d.item && !d.entry) { and all {{d.project?.items.length}} items and {{d.project?.entries.length}} journal entries}? This cannot be undone.</div>
          <div class="bar">
            <button type="button" [disabled]="busy" (click)="confirming=false">Keep</button>
            <button type="button" class="danger" [disabled]="busy" (click)="remove()">Confirm deletion</button>
          </div>
        } @else {
          <div class="bar">
            <button type="button" [disabled]="busy" (click)="cancelEdit()">Cancel</button>
            <button class="primary" type="submit" [disabled]="busy || !validDraft">Save {{entity}}</button>
            @if (editing) {<button type="button" class="danger" [disabled]="busy" (click)="confirming=true">Delete {{entity}}</button>}
          </div>
        }
      </form>
    } @else if (reviewing) {
      <div class="bar">
        <button [disabled]="busy" (click)="reviewing=false;buildRows()">Back to workspace</button>
        <button [disabled]="busy" (click)="refresh()">Refresh</button>
      </div>
      <h3>Project review</h3>
      <label>Scope<select aria-label="Review scope" [disabled]="busy" (change)="reviewScope=$any($event.target).value;buildRows()">
        <option value="" [selected]="!reviewScope">All projects</option>
        @for(p of projects;track p.id){<option [value]="p.id" [selected]="p.id===reviewScope">{{p.title}}</option>}
      </select></label>
      @if(!busy && !message){
        @if(review.first;as focus){
          <div class="overview">
            <small>Suggested focus · {{focus.project.title}}</small>
            <strong>{{focus.item.title}}</strong>
            <div class="copy">{{focus.reason}} · {{focus.item.priority}} priority</div>
            {{review.action}}
          </div>
          @for(group of review.groups;track group.title){
            <h4>{{group.title}} · {{group.rows.length}}</h4>
            @for(row of group.rows;track row.item.id){
              <div class="entry">
                <div class="content">
                  <small>{{row.project.title}} · {{row.item.kind}} · {{row.item.priority}} priority</small>
                  <strong>{{row.item.title}}</strong>
                  <small class="urgent">{{row.reason}}</small>
                  <small>{{states[row.item.status]}} · {{row.item.due || 'No deadline'}}</small>
                </div>
                <button title="Edit item" (click)="itemEdit(row.project,row.item)">Edit</button>
              </div>
            }
          }
        } @else {<p>Nothing needs attention in this review.</p>}
        <div class="note">As of {{today}} · Open items overdue or due within seven days, plus goals unchanged for at least 14 days. Earlier deadline groups come first, then higher priority. Each item appears once.</div>
      }
    } @else {
      <div class="switcher">
        <button [attr.aria-pressed]="todayView" [disabled]="busy" (click)="switchView(true)">Today</button>
        <button [attr.aria-pressed]="!todayView && !journal" [disabled]="busy" (click)="switchView(false)">Projects</button>
        <button [attr.aria-pressed]="journal" [disabled]="busy" (click)="switchView(false,true)">Journal</button>
      </div>
      <div class="bar">
        @if (!todayView && projects.length) {
          <select aria-label="Current project" [disabled]="busy" (change)="selected=$any($event.target).value;buildRows()">
            @for (p of projects; track p.id) {<option [value]="p.id" [selected]="p.id===selected">{{p.title}}</option>}
          </select>
        }
        <button class="primary" [disabled]="busy" (click)="projectEdit()"><ae-icon name="plus"/>New project</button>
        <button class="primary" [disabled]="busy || !projects.length" (click)="beginPlan()"><ae-icon name="star"/>AI planner</button>
        <button [disabled]="busy" (click)="panel.close();brief.emit()">Daily briefing</button>
        <button [disabled]="busy" (click)="refresh()">Refresh</button>
      </div>
      @if(!busy && !message && projects.length){
        <button class="review-link primary" (click)="beginReview()">
          <span>Project review · {{review.count}} flagged across projects</span><b>Review →</b>
        </button>
      }
      @if (todayView) {
        <div class="overview">
          <div class="summary"><strong>{{dayLabel}}</strong><b>{{rows.length}} open</b></div>
          <div class="copy">{{late}} overdue · {{dueToday}} due today · {{rows.length-late-dueToday}} later or unscheduled</div>
          <small>Across all projects, ordered by deadline group, priority and date.</small>
        </div>
      } @else if (current; as p) {
        <div class="overview">
          <div class="summary"><strong>{{p.title}}</strong><button title="Edit project" class="icon" [disabled]="busy" (click)="projectEdit(p)"><ae-icon name="pen"/></button></div>
          @if (p.description) {<div class="copy">{{p.description}}</div>}
          <div class="track"><div [style.width.%]="percent"></div></div>
          <small>{{completed}} of {{p.items.length}} complete · {{percent}}%</small>
        </div>
        @if (journal) {
          <div class="bar">
            @for (kind of entryKinds; track kind) {
              <button class="primary" [disabled]="busy" (click)="entryEdit(p,kind)"><ae-icon name="plus"/>New {{kind}}</button>
            }
          </div>
          @for (entry of p.entries; track entry.id) {
            <div class="entry">
              <div class="content">
                <small>{{entry.kind}} · {{created(entry)}}</small>
                <strong>{{entry.title}}</strong>
                @if (entry.kind==='decision') {
                  <div class="copy"><b>Options</b> · {{entry.alternatives}}</div>
                  <div class="copy"><b>Choice</b> · {{entry.choice}}</div>
                }
                @if (entry.description) {
                  <div class="copy">@if (entry.kind==='decision') {<b>Rationale</b> · }{{entry.description}}</div>
                }
              </div>
              <button class="icon" title="Edit entry" [disabled]="busy" (click)="entryEdit(p,entry.kind,entry)"><ae-icon name="pen"/></button>
            </div>
          } @empty {<p>Save a note, capture an idea or record a decision for this project.</p>}
        } @else {
          <button class="primary" [disabled]="busy" (click)="itemEdit(p)"><ae-icon name="plus"/>New item</button>
        }
      }
      @for (row of journal ? [] : rows; track row.item.id) {
        <div class="entry">
          <button class="check" [disabled]="busy" [attr.aria-pressed]="row.item.status==='done'"
            [attr.aria-label]="(row.item.status==='done'?'Reopen ':'Complete ')+row.item.title" (click)="toggle(row)">
            @if (row.item.status==='done') {<ae-icon name="check"/>}
          </button>
          <div class="content">
            @if (todayView) { <small>{{row.project.title}}</small> }
            <strong [class.done]="row.item.status==='done'">{{row.item.title}}</strong>
            <small>{{row.item.kind}} · {{states[row.item.status]}} · {{row.item.priority}} priority</small>
            <small [class.urgent]="row.item.status!=='done' && group(row.item)<2">{{deadline(row.item)}}</small>
            @if (row.item.description) {<div class="copy">{{row.item.description}}</div>}
          </div>
          <button class="icon" title="Edit item" [disabled]="busy" (click)="itemEdit(row.project,row.item)"><ae-icon name="pen"/></button>
        </div>
      } @empty {
        @if (!busy && !message && (!journal || !projects.length)) {<p>{{!projects.length?'Create your first project to get started.':todayView?'All caught up. No open items.':'Add a task, goal or milestone.'}}</p>}
      }
      <div class="note">Shared locally with everyone using this app. Workspace entries are separate from chats and memory.</div>
    }
    <div role="status">{{busy?'Updating workspace…':message}}</div>
  </dialog>`
})
export class PersonalWorkspace {
  @Output() brief=new EventEmitter<void>();
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  private cd=inject(ChangeDetectorRef);
  projects:Project[]=[];
  rows:Row[]=[];
  selected='';
  todayView=false;
  journal=false;
  planning=false;
  reviewing=false;
  reviewScope='';
  review=reviewProjects([],localDate());
  entryKinds:JournalFields['kind'][]=['note','idea','decision'];
  today=localDate();
  dayLabel='';
  busy=false;
  message='';
  confirming=false;
  draft?:Draft;
  states=states;
  statuses=Object.keys(states) as Fields['status'][];
  completed=0;
  percent=0;
  late=0;
  dueToday=0;
  get current(){return this.projects.find(p=>p.id===this.selected);}
  get fields(){return this.draft && 'priority' in this.draft.fields?this.draft.fields:undefined;}
  get journalFields(){return this.draft && 'choice' in this.draft.fields?this.draft.fields:undefined;}
  get entity(){return this.journalFields?.kind || (this.fields?'item':'project');}
  get editing(){return !!(this.journalFields?this.draft?.entry:this.fields?this.draft?.item:this.draft?.project);}
  get validDraft(){
    const entry=this.journalFields;
    return !!this.draft?.fields.title.trim() && (entry?.kind!=='decision' ||
      !!(entry.alternatives.trim() && entry.choice.trim() && entry.description.trim()));
  }
  created(entry:Entry){return new Date(entry.created).toLocaleDateString(undefined,{dateStyle:'medium'});}

  open(today=false,planner=false,review=false){
    this.cancelEdit();
    this.reviewing=review;
    this.reviewScope='';
    this.planning=false;
    this.journal=false;
    this.todayView=today;
    this.panel.nativeElement.showModal();
    void this.update().then(()=>{if(planner && !this.message && this.panel.nativeElement.open) this.beginPlan();});
  }
  beginReview(){
    this.reviewing=true;
    this.reviewScope='';
    this.buildRows();
  }
  beginPlan(){
    this.today=localDate();
    this.planning=true;
    this.message='';
    this.cd.markForCheck();
  }
  resetPlanner(){this.planning=false;this.message='';}
  applyPlan(plan:Approval){
    const project=plan.project;
    void this.update(async()=>{
      const base='/'+project.id;
      if(plan.kind==='day'){
        await this.request(base+'/entries','POST',{revision:project.revision,kind:'note',
          title:'Daily schedule · '+plan.date,description:plan.description});
      } else {
        await this.request(base+'/goals/'+plan.goal.id+'/tasks','POST',{revision:project.revision,tasks:plan.tasks});
      }
      this.planning=false;
      this.todayView=false;
      this.journal=plan.kind==='day';
      this.selected=project.id;
    });
  }
  group(item:Item){
    if(item.status==='done') return 4;
    if(!item.due) return 3;
    return item.due<this.today?0:item.due===this.today?1:2;
  }
  deadline(item:Item){
    if(!item.due) return 'No deadline';
    const date=new Date(item.due+'T12:00:00').toLocaleDateString(undefined,{dateStyle:'medium'});
    return this.group(item)===0?'Overdue · '+date:this.group(item)===1?'Due today':date;
  }
  switchView(today:boolean,journal=false){
    this.journal=journal;
    this.todayView=today;
    this.buildRows();
  }
  buildRows(){
    this.today=localDate();
    if(!this.reviewing || !this.projects.some(p=>p.id===this.reviewScope)) this.reviewScope='';
    this.review=reviewProjects(this.projects.filter(p=>!this.reviewScope || p.id===this.reviewScope),this.today);
    this.dayLabel=new Date().toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
    const projects=this.todayView?this.projects:this.current?[this.current]:[];
    const rows=projects.flatMap(project=>project.items.map(item=>({project,item})));
    this.completed=rows.filter(r=>r.item.status==='done').length;
    this.percent=rows.length?Math.round(this.completed*100/rows.length):0;
    this.rows=rows.filter(r=>!this.todayView || r.item.status!=='done').sort(({item:a},{item:b})=>
      this.group(a)-this.group(b) || priority[a.priority]-priority[b.priority] ||
      (a.due||'').localeCompare(b.due||'') || a.title.localeCompare(b.title));
    this.late=this.rows.filter(r=>this.group(r.item)===0).length;
    this.dueToday=this.rows.filter(r=>this.group(r.item)===1).length;
  }
  cancelEdit(){
    this.draft=undefined;this.confirming=false;this.message='';
  }
  projectEdit(project?:Project){
    this.cancelEdit();
    this.draft={project,fields:{title:project?.title||'',description:project?.description||''}};
  }
  entryEdit(project:Project,kind:JournalFields['kind'],entry?:Entry){
    this.cancelEdit();
    this.draft={project,entry,fields:{kind,title:entry?.title||'',description:entry?.description||'',
      alternatives:entry?.alternatives||'',choice:entry?.choice||''}};
  }
  itemEdit(project:Project,item?:Item){
    this.cancelEdit();
    this.draft={project,item,fields:{title:item?.title||'',description:item?.description||'',
      priority:item?.priority||'normal',kind:item?.kind||'task',due:item?.due||null,status:item?.status||'todo'}};
  }
  private async request<T>(path='',method='GET',body?:object):Promise<T>{
    const response=await fetch('/api/v1/workspace'+path,{
      method,cache:'no-store',headers:{'X-Aether':'local','Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok) throw Error(response.status===409?'Project changed. Cancel and refresh before editing again.':
      response.status===422?'Check the title, description and due date.':'Workspace unavailable. Refresh before retrying.');
    return response.json();
  }
  private async update(action?:()=>Promise<void>){
    if(this.busy) return;
    this.busy=true;this.message='';
    try {
      if(action){await action();this.cancelEdit();}
      this.projects=await this.request<Project[]>();
      if(!this.current) this.selected=this.projects[0]?.id||'';
      this.buildRows();
    } catch(error) {
      this.message=error instanceof Error?error.message:'Refresh before retrying.';
    } finally { this.busy=false;this.cd.markForCheck(); }
  }
  refresh(){void this.update();}
  save(){
    const d=this.draft;
    if(!d || this.confirming || !this.validDraft) return;
    const child=this.journalFields?'/entries':this.fields?'/items':'';
    const id=d.item?.id || d.entry?.id;
    const path=d.project?'/'+d.project.id+child+(id?'/'+id:''):'';
    const method=this.editing?'PUT':'POST';
    void this.update(async()=>{
      const result=await this.request<{id:string}>(path,method,{...d.fields,revision:d.project?.revision});
      if(!child){this.selected=result.id;this.todayView=false;}
    });
  }
  remove(){
    if(!this.confirming || !this.draft?.project) return;
    const {project,item,entry}=this.draft;
    const path='/'+project.id+(item?'/items/'+item.id:entry?'/entries/'+entry.id:'');
    void this.update(async()=>{await this.request(path,'DELETE',{revision:project.revision});});
  }
  toggle({project,item}:Row){
    const {id,updated_at,...fields}=item;
    void this.update(async()=>{
      await this.request('/'+project.id+'/items/'+id,'PUT',{
        ...fields,revision:project.revision,status:item.status==='done'?'todo':'done'
      });
    });
  }
}
