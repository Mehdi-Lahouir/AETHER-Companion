import {ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, inject} from '@angular/core';
import type {Item, Project} from './workspace';

type Block={source:number;action:string;minutes:number};
type Task={title:string;priority:Item['priority'];due:string|null};
export type Approval=
  | {project:Project;kind:'day';date:string;description:string}
  | {project:Project;kind:'goal';goal:Item;tasks:Task[]};

@Component({
  selector:'personal-planner', standalone:true,
  styles:[`
    .bar,.line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}
    .bar button{background:var(--soft)}
    .bar .primary{background:var(--wash);color:var(--accent)}
    .panel{border:1px solid var(--edge);background:var(--soft);border-radius:14px;padding:12px;margin:12px 0}
    .pick{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--edge)}
    label,small{display:block}
    small{color:var(--muted)}
    .line label{flex:1;min-width:120px}
    select,input:not([type=checkbox]){background:var(--base);display:block;border:1px solid var(--edge);
      padding:9px;border-radius:9px;font:inherit;color:inherit;width:100%;margin-top:5px}
    input[type=checkbox]{accent-color:var(--accent);width:18px;height:18px;flex:none}
    .time{font-weight:700;color:var(--accent);margin-bottom:5px}
    .mode{background:var(--wash);color:var(--accent);padding:4px 8px;border-radius:8px;font-size:12px}
  `],
  template:`
    <div class="bar"><strong>AI planner</strong><span class="mode">Local model</span></div>
    @if (!review) {
      <div class="switcher">
        <button [disabled]="running" [attr.aria-pressed]="!goalMode" (click)="change(selected,false)">Daily schedule</button>
        <button [disabled]="running" [attr.aria-pressed]="goalMode" (click)="change(selected,true)">Break down a goal</button>
      </div>
      <label>Project<select aria-label="Planning project" [disabled]="running" (change)="change($any($event.target).value,goalMode)">
        <option value="" [selected]="!selected">Choose a project</option>
        @for (p of projects; track p.id) {<option [value]="p.id" [selected]="selected===p.id">{{p.title}}</option>}
      </select></label>
      @if (project; as p) {
        @if (goalMode) {
          <label class="panel">Open goal<select aria-label="Open goal" [disabled]="running" (change)="goalId=$any($event.target).value">
            <option value="">Choose a goal</option>
            @for (item of available; track item.id) {<option [value]="item.id">{{item.title}}</option>}
          </select></label>
          @if (!available.length) {<small>Add an open goal to this project first.</small>}
          @if (chosen[0]; as goal) {<small>{{goal.priority}} priority · {{goal.status}} · {{goal.due || 'No deadline'}}</small>}
        } @else {
          <div class="line">
            <label>Start time<input type="time" [value]="start" [disabled]="running" (input)="start=$any($event.target).value"></label>
            <label>Available minutes<input type="number" min="15" max="480" [disabled]="running" [value]="budget" (input)="budget=$any($event.target).valueAsNumber"></label>
          </div>
          <strong>Choose up to eight open items for {{today}}</strong>
          @for (item of available; track item.id) {
            <label class="pick">
              <input type="checkbox" [checked]="ids.has(item.id)" [disabled]="running || (!ids.has(item.id) && ids.size>=8)" (change)="toggle(item.id)">
              <span>{{item.title}}<small>{{item.kind}} · {{item.priority}} priority · {{item.status}} · {{item.due || 'No deadline'}}</small></span>
            </label>
          } @empty {<small>Add an open item to this project first.</small>}
          @if (!validWindow) {<small>Choose 15–480 minutes ending by midnight.</small>}
        }
        <div class="panel">
          <small>The model receives the date, selected titles, types, priorities, statuses, deadlines and any time budget. Descriptions and journal entries stay out. Review suggestions before saving.</small>
        </div>
      } @else if (!projects.length) {<small>Create a project and add items first.</small>}
    } @else {
      <div class="panel"><strong>{{project?.title}}</strong><small>Review the proposal. Nothing has been saved yet.</small></div>
      @if (goalMode) {
        <strong>{{chosen[0].title}}</strong>
        <small>New tasks start as To do. Priority and deadline default to the goal's settings. The goal stays open.</small>
        @for (task of tasks; track $index; let i=$index) {
          <div class="panel">
            <label>Task {{i+1}}<input [disabled]="saving" maxlength="120" [value]="task.title" (input)="task.title=$any($event.target).value"></label>
            <div class="line">
              <label>Priority<select [disabled]="saving" (change)="task.priority=$any($event.target).value">
                @for (level of ['high','normal','low']; track level) {<option [selected]="level===task.priority" [value]="level">{{level}}</option>}
              </select></label>
              <label>Due date<input [disabled]="saving" type="date" [value]="task.due||''" (input)="task.due=$any($event.target).value||null"></label>
              <button [disabled]="saving" (click)="tasks.splice(i,1)">Remove</button>
            </div>
          </div>
        }
        @if (!validTasks) {<small>Keep at least one task and use distinct, nonempty titles.</small>}
      } @else {
        <strong>{{today}} · {{total}} / {{budget}} minutes</strong>
        @for (block of blocks; track block.source; let i=$index) {
          <div class="panel">
            <div class="time">{{range(i)}}</div>
            <strong>{{chosen[block.source-1].title}}</strong>
            <div class="line">
              <label>Next action<input maxlength="120" [disabled]="saving" [value]="block.action" (input)="block.action=$any($event.target).value"></label>
              <label>Minutes<input type="number" min="1" [disabled]="saving" [value]="block.minutes" (input)="block.minutes=$any($event.target).valueAsNumber || 0"></label>
            </div>
          </div>
        }
        <small>Saving adds one journal note. It leaves tasks and deadlines unchanged.</small>
        @if (!validBlocks) {<small>Enter a next action and positive whole minutes per block within the budget.</small>}
      }
    }
    <div role="status">{{running?'Planning with the local model…':message}}</div>
    <div class="bar">
      <button [disabled]="saving" (click)="leave.emit()">{{review?'Discard plan':running?'Stop planning':'Back to workspace'}}</button>
      @if (review) {
        <button class="primary" [disabled]="saving || !(goalMode?validTasks:validBlocks)" (click)="approve()">{{goalMode?'Approve tasks':'Save schedule to journal'}}</button>
      } @else {
        <button class="primary" [disabled]="running || !chosen.length || (!goalMode && !validWindow)" (click)="generate()">Generate plan</button>
      }
    </div>
  `
})
export class PersonalPlanner implements OnDestroy {
  @Input() projects:Project[]=[];
  @Input() selected='';
  @Input() today='';
  @Input() saving=false;
  @Output() apply=new EventEmitter<Approval>();
  @Output() leave=new EventEmitter<void>();
  private cd=inject(ChangeDetectorRef);
  private controller?:AbortController;
  ids=new Set<string>();
  goalMode=false;
  goalId='';
  start='09:00';
  budget=90;
  blocks:Block[]=[];
  tasks:Task[]=[];
  message='';
  review=false;
  get running(){return !!this.controller;}
  get project(){return this.projects.find(p=>p.id===this.selected);}
  get available(){return this.project?.items.filter(t=>t.status!=='done' && (!this.goalMode || t.kind==='goal'))||[];}
  get chosen(){return this.available.filter(t=>this.goalMode?t.id===this.goalId:this.ids.has(t.id));}
  get startMinute(){
    const [h,m]=this.start.split(':').map(Number);
    return h*60+m;
  }
  get validWindow(){return Number.isInteger(this.budget) && this.budget>=15 && this.budget<=480 && this.startMinute+this.budget<=1440;}
  get validTasks(){
    const titles=this.tasks.map(t=>t.title.trim().replace(/\s+/g,' ').toLowerCase());
    return !!titles.length && titles.every(Boolean) && new Set(titles).size===titles.length;
  }
  get total(){return this.blocks.reduce((sum,b)=>sum+b.minutes,0);}
  get validBlocks(){
    return this.blocks.length>0 && this.total<=this.budget && this.blocks.every(b=>b.action.trim() && Number.isInteger(b.minutes) && b.minutes>0);
  }
  range(i:number){
    const time=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    const start=this.blocks.slice(0,i).reduce((sum,b)=>sum+b.minutes,this.startMinute);
    return time(start)+' – '+time(start+this.blocks[i].minutes);
  }
  change(id:string,goal:boolean){
    this.selected=id;this.goalMode=goal;this.goalId='';this.ids.clear();this.message='';
  }
  toggle(id:string){if(!this.ids.delete(id)) this.ids.add(id);}
  ngOnDestroy(){this.controller?.abort();}
  async generate(){
    if(this.running || !this.chosen.length || (!this.goalMode && !this.validWindow)) return;
    const controller=this.controller=new AbortController();
    const items=this.chosen.map(({title,kind,priority,status,due})=>({title,kind,priority,status,due}));
    this.message='';
    try {
      const response=await fetch('/api/v1/planner/'+(this.goalMode?'goal':'day'),{
        method:'POST',headers:{'X-Aether':'local','Content-Type':'application/json'},
        body:JSON.stringify({today:this.today,items,minutes:this.goalMode?undefined:this.budget}),
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(220000)]),cache:'no-store'
      });
      const result=await response.json();
      controller.signal.throwIfAborted();
      if(!response.ok) throw Error(typeof result.detail==='string'?result.detail:'Check the selected items.');
      if(this.goalMode){
        const {priority,due}=items[0];
        this.tasks=result.tasks.map((title:string)=>({title,priority,due}));
      } else this.blocks=result.blocks;
      this.review=true;
    } catch(error) {
      this.message=error instanceof Error?error.message:'Planning unavailable.';
    } finally {
      this.controller=undefined;
      if(!controller.signal.aborted) this.cd.markForCheck();
    }
  }
  approve(){
    const project=this.project;
    if(!project || !this.review || this.saving) return;
    if(this.goalMode && this.validTasks){
      this.apply.emit({kind:'goal',project,goal:this.chosen[0],tasks:this.tasks});
    } else if(!this.goalMode && this.validBlocks){
      const description=this.blocks.map((b,i)=>this.range(i)+' · '+this.chosen[b.source-1].title+'\n'+b.action).join('\n\n');
      if(description.length>2000){this.message='Shorten the actions to fit a 2,000-character journal note.';return;}
      this.apply.emit({kind:'day',project,date:this.today,description});
    }
  }
}
