import {ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, OnDestroy, Output, ViewChild, inject} from '@angular/core';
import {localDate, reviewProjects} from './review';
import type {Project} from './workspace';

const key='aether.daily-briefing.v1';
const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
type Schedule={time:string;day?:string;until?:number};

@Component({
  selector:'daily-briefing',standalone:true,
  styles:[`
    dialog{width:min(94%,560px);max-height:90dvh;overflow-wrap:anywhere}
    .banner,.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .banner{margin:0 auto 6px;width:fit-content;justify-content:center;background:var(--wash);border-radius:14px}
    .banner button{font-size:12px;padding:8px}
    .primary{color:var(--accent);background:var(--wash)}
    .counts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}
    .counts div,.focus{padding:12px;background:var(--soft);border:1px solid var(--edge);border-radius:12px}
    .counts b{display:block;font-size:20px;color:var(--accent)}
    .focus strong{display:block;font-size:18px}
    .focus p{margin:6px 0}
    .settings{border-top:1px solid var(--edge);padding-top:14px;margin-top:16px}
    input{accent-color:var(--accent)}
    input[type=time]{padding:6px;border:1px solid var(--edge);border-radius:8px}
    .row{margin:8px 0}
    @media(max-width:480px){dialog{padding:14px}.banner button{font-size:11px;padding:6px}}
  `],
  template:`
    @if(due){
      <div class="banner" role="region" aria-label="Daily reminder">
        <button class="primary" (click)="open()">Daily briefing</button>
        <button (click)="respond(true)">Snooze 1 hour</button>
        <button (click)="respond(false)">Dismiss today</button>
        @if(bannerError){<small role="alert">Could not save your choice. Check browser storage.</small>}
      </div>
    }
    <dialog #panel aria-label="Daily briefing" (close)="!panel.open && reset()">
      <div class="title">Daily briefing<button (click)="panel.close()">Close</button></div>
      @if(busy){<p>Checking open work…</p>}
      @if(error){<p role="alert">{{error}}</p>}
      @if(summary;as s){
        <small>{{date}} · {{openCount}} open across {{total}} {{total===1?'project':'projects'}}</small>
        <div class="counts">
          @for(box of s.counts;track box.title){<div><b>{{box.count}}</b>{{box.title}}</div>}
        </div>
        @if(s.first; as focus){
          <div class="focus">
            <small>Start here · {{focus.project.title}}</small>
            <strong>{{focus.item.title}}</strong>
            <small>{{focus.reason}} · {{focus.item.priority}} priority</small>
            <p>{{s.action}}</p>
          </div>
        } @else {<p>{{openCount?'No deadlines or goals flagged for review.':'No open work today.'}}</p>}
      }
      <div class="row">
        <button class="primary" (click)="panel.close();review.emit()">Open project review</button>
        <button [disabled]="busy" (click)="load()">Refresh</button>
      </div>
      <div class="settings">
        <label><input type="checkbox" [checked]="enabled" (change)="enabled=!enabled;notice=''"> Daily reminder</label>
        @if(enabled){
          <div class="row"><label>Local time <input type="time" [value]="time" (input)="time=$any($event.target).value;notice=''"></label></div>
        }
        <p>Show a private banner in this browser when AETHER is open or you return later that day. No desktop alerts. Reading a briefing after its scheduled time clears today’s reminder.</p>
        <button class="primary" [disabled]="enabled && !validTime" (click)="save()">Save reminder</button>
        <small role="status">{{notice}}</small>
      </div>
    </dialog>
  `
})
export class DailyBriefing implements OnDestroy {
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  @Output() review=new EventEmitter<void>();
  private cd=inject(ChangeDetectorRef);
  private controller?:AbortController;
  private schedule?:Schedule;
  private timer?:number;
  due=false;
  bannerError=false;
  enabled=false;
  time='09:00';
  date='';
  busy=false;
  notice='';
  error='';
  openCount=0;
  total=0;
  summary?:ReturnType<typeof reviewProjects>;
  get validTime(){return clock.test(this.time);}

  ngOnInit(){this.sync();}
  ngOnDestroy(){clearTimeout(this.timer);this.reset();}
  @HostListener('window:storage',['$event'])
  storage(event:StorageEvent){
    if(event.key===key || event.key===null){
      this.sync();
      if(this.panel.nativeElement.open) this.editSettings();
    }
  }
  @HostListener('document:visibilitychange')
  @HostListener('window:focus')
  sync(){
    clearTimeout(this.timer);
    this.schedule=undefined;
    try{
      const data=JSON.parse(localStorage.getItem(key) || 'null');
      if(typeof data?.time==='string' && clock.test(data.time)) this.schedule=data;
    } catch { /* Missing or blocked storage leaves scheduling off. */ }
    const now=new Date(), s=this.schedule;
    this.due=!!s && now.toTimeString().slice(0,5)>=s.time &&
      (s.day!==localDate(now) || (!!s.until && now.getTime()>=s.until));
    if(s){
      const nextMinute=60000-now.getTime()%60000;
      const snoozeLeft=(s.until || 0)-now.getTime();
      this.timer=window.setTimeout(()=>this.sync(),snoozeLeft>0?Math.min(nextMinute,snoozeLeft):nextMinute);
    }
    this.cd.markForCheck();
  }
  private persist(value?:Schedule){
    try{
      if(value) localStorage.setItem(key,JSON.stringify(value));
      else localStorage.removeItem(key);
      this.bannerError=false;
      this.sync();
      return true;
    } catch {
      this.notice='Browser storage is unavailable. Reminder changes could not be saved.';
      return false;
    }
  }
  respond(snooze:boolean){
    this.sync();
    if(!this.due || !this.schedule) return;
    const now=new Date();
    this.bannerError=!this.persist({time:this.schedule.time,day:localDate(now),
      until:snooze ? now.getTime()+3600000 : undefined});
  }
  private editSettings(){
    this.enabled=!!this.schedule;
    this.time=this.schedule?.time || '09:00';
    this.notice='';
  }
  save(){
    if(this.enabled && !this.validTime) return;
    const value=this.enabled ? this.schedule?.time===this.time ? this.schedule : {time:this.time} : undefined;
    if(this.persist(value)) this.notice=this.enabled?'Daily reminder saved for '+this.time+'.':'Daily reminder off.';
  }
  open(){
    this.sync();
    this.editSettings();
    this.panel.nativeElement.showModal();
    void this.load();
  }
  reset(){
    this.controller?.abort();
    this.summary=undefined;
    this.busy=false;
  }
  async load(){
    this.reset();
    const controller=this.controller=new AbortController();
    this.busy=true;
    this.error='';
    try{
      const response=await fetch('/api/v1/workspace',{cache:'no-store',headers:{'X-Aether':'local'},
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
      if(!response.ok) throw Error();
      const projects:Project[]=await response.json();
      if(controller.signal.aborted || !this.panel.nativeElement.open) return;
      this.date=localDate();
      this.total=projects.length;
      this.openCount=projects.reduce((n,p)=>n+p.items.filter(i=>i.status!=='done').length,0);
      this.summary=reviewProjects(projects,this.date);
      this.respond(false);
    } catch {
      if(!controller.signal.aborted) this.error='Workspace unavailable. Refresh to try again.';
    } finally {
      if(this.controller===controller){this.busy=false;this.cd.markForCheck();}
    }
  }
}
