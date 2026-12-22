import 'zone.js';
import '@angular/compiler';
import { Component, OnDestroy, ViewChild, ElementRef, HostListener, ChangeDetectorRef, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import {Icon, Wave} from './visuals';
import {MemoryCenter} from './memory';
import {FileFinder} from './finder';
import {FileOrganizer} from './organizer';
import {PersonalWorkspace} from './workspace';
import {DailyBriefing} from './briefing';
import {ProjectContext, ProjectChat} from './project-context';
import {localRequest} from './commands';
import {template} from './view';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';

const markdown = new MarkdownIt({
  html: false,
  highlight(code, language) {
    return hljs.getLanguage(language) ? hljs.highlight(code, {language}).value : '';
  }
}).disable(['image','link','autolink']);

type Summary = ProjectChat & {id:string; title:string; revision:number};
type Chat = Partial<Summary> & {
  messages: Message[]; draft:string; mode:string; temporary:boolean;
};
function blankChat(): Chat {
  return {messages:[],draft:'',mode:'think',temporary:false};
}
async function historyRequest<T>(path='', method='GET', data?:object): Promise<T> {
  const result = await fetch('/api/v1/conversations'+path, {
    method, headers:{'X-Aether':'local','Content-Type':'application/json'},
    body: data ? JSON.stringify(data) : undefined, cache:'no-store'
  });
  if (!result.ok) throw Error(result.status===409 || result.status===404
    ? 'Chat changed in another tab. Reload before editing it.'
    : 'History unavailable. Check the database and try again.');
  return result.json();
}
type Route = {role:string;model:string;reason:string;fallback:boolean};
type Specialist = {model:string;installed:boolean};
type Message = { role: 'user' | 'assistant'; content: string; mode?: string; html?: string; notes?:string[]; fallback?:boolean; route?:Route };
type Status = {
  password_required?: boolean;
  model: string;
  state: 'ready' | 'missing' | 'offline';
  busy: boolean;
  queued: boolean;
  loaded: {model:string; size_mb: number; vram_mb: number} | null;
  specialists?: {coding:Specialist;reasoning:Specialist};
  metrics: { mode: string; cpu: number; free_mb: number; allowed: boolean; min_mb: number; max_cpu: number };
};

@Component({
  selector: 'companion-root',
  standalone: true,
  imports: [Icon, Wave, MemoryCenter, FileFinder, FileOrganizer, PersonalWorkspace, ProjectContext, DailyBriefing],
  template
})
class Companion implements OnDestroy {
  @ViewChild(FileFinder) finder!: FileFinder;
  @ViewChild(FileOrganizer) organizer!: FileOrganizer;
  @ViewChild(PersonalWorkspace) workspace!: PersonalWorkspace;
  @ViewChild(DailyBriefing) briefing!: DailyBriefing;
  get request() { return localRequest(this.current.draft); }
  get canSend() {
    if(this.locked || !this.current.draft.trim()) return false;
    const request=this.request;
    return request ? request.kind!=='invalid' : !this.notice && !/^\/chat$/i.test(this.current.draft.trim());
  }
  @ViewChild(MemoryCenter) memory!: MemoryCenter;
  ngAfterViewInit() { void this.memory.count(); }
  clearRecall() {
    for (const chat of this.chats) for (const item of chat.messages) delete item.notes;
  }
  @ViewChild('input') input!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('thread') thread!: ElementRef<HTMLElement>;
  prompts = [
    {icon:'idea',label:'Brainstorm',text:'Help me brainstorm ideas for '},
    {icon:'plan',label:'Make a plan',text:'Help me build a step-by-step plan for '},
    {icon:'pen',label:'Write',text:'Help me draft '},
    {icon:'code',label:'Code',text:'Help me write code that '}
  ];
  narrow = matchMedia('(max-width: 760px)');
  sidebar = !this.narrow.matches;
  light = false;
  query = '';
  current = blankChat();
  preference='auto';
  modes = ['think','challenge','decide','plan','create'];
  matches = new Set<string>();
  searching = 0;
  syncing = false;
  renameText = '';
  historyError = '';
  get locked() { return this.running || this.syncing; }
  async loadHistory() {
    try {
      const rows = await historyRequest<Summary[]>();
      const existing = new Set(this.chats.map(c=>c.id));
      for (const row of rows) {
        if (!existing.has(row.id)) this.chats.push({...blankChat(), ...row});
      }
      this.historyError = '';
    } catch { this.historyError = 'History offline'; }
    this.change.markForCheck();
  }
  exportChat() {
    if (this.locked || !this.messages.length) return;
    const data = {
      format:'aether-chat-v1',
      title:this.current.title || this.messages[0].content.slice(0,80),
      messages:this.messages.map(({role,content,mode})=>({role,content,mode}))
    };
    const a=document.createElement('a');
    a.download='aether-chat-'+new Date().toISOString().slice(0,10)+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  search(value:string) {
    this.query=value;
    this.matches.clear();
    clearTimeout(this.searching);
    if (!value.trim()) return;
    this.searching=window.setTimeout(async()=>{
      try {
        const rows=await historyRequest<Summary[]>('/search','POST',{query:value});
        if(this.query===value) this.matches = new Set(rows.map(r=>r.id));
      } catch { this.historyError='Search unavailable'; }
      this.change.markForCheck();
    },250);
  }
  async rename() {
    const chat=this.target;
    if (!chat?.id || !this.renameText.trim() || this.locked) return;
    this.syncing=true;
    try {
      const saved=await historyRequest<Summary>('/'+chat.id,'PATCH',{
        revision:chat.revision,title:this.renameText.trim()
      });
      Object.assign(chat,saved);
      this.target=undefined;
      this.error='';
    } catch(e) { this.error=String(e); }
    finally { this.syncing=false; this.change.markForCheck(); }
  }
  chats = [this.current];
  target?: Chat;
  copied?: Message;
  follow = true;

  get messages() { return this.current.messages; }
  get filtered() {
    const q = this.query.trim().toLowerCase();
    return this.chats.filter(c => !q || (c.id && this.matches.has(c.id)) ||
      c.title?.toLowerCase().includes(q) || c.project_title?.toLowerCase().includes(q) ||
      c.messages.some(m=>m.content.toLowerCase().includes(q)));
  }
  closeMobile() { if (this.narrow.matches) this.sidebar=false; }
  focus() { requestAnimationFrame(()=>this.input.nativeElement.focus()); }
  async select(chat: Chat) {
    if (this.locked) return;
    if (chat.id && !chat.messages.length) {
      this.syncing=true;
      try {
        const saved=await historyRequest<Summary & {messages:Message[]}>('/'+chat.id);
        for (const m of saved.messages) if (m.role==='assistant') m.html=markdown.render(m.content);
        Object.assign(chat,saved);
        chat.mode=chat.messages.at(-1)?.mode || 'think';
      } catch(e) { this.error=String(e); return; }
      finally { this.syncing=false; this.change.markForCheck(); }
    }
    this.current = chat;
    this.error = '';
    this.closeMobile();
    this.follow = true;
    requestAnimationFrame(()=>this.thread.nativeElement.scrollTop=this.thread.nativeElement.scrollHeight);
  }
  newChat() {
    if (this.locked) return;
    this.query = '';
    const blank = this.chats.find(c=>!c.id && !c.messages.length && !c.draft && !c.project_link);
    if (!blank) this.chats.unshift(blankChat());
    this.select(blank || this.chats[0]);
    this.focus();
  }
  async remove() {
    if (!this.target || this.locked) return;
    if (this.target.id) {
      this.syncing=true;
      try {
        await historyRequest('/'+this.target.id,'DELETE',{revision:this.target.revision});
        this.clearRecall();
        void this.memory.count();
      } catch(e) { this.error=String(e); return; }
      finally { this.syncing=false; this.change.markForCheck(); }
    }
    this.chats = this.chats.filter(c=>c!==this.target);
    if (!this.chats.length) this.newChat();
    else if (this.current===this.target) this.newChat();
    this.target = undefined;
    this.query = '';
  }
  @HostListener('document:keydown.alt.n', ['$event'])
  shortcut(e: KeyboardEvent) {
    if (!document.querySelector('dialog[open]')) { e.preventDefault(); this.newChat(); }
  }
  async copy(item:Message) {
    try {
      await navigator.clipboard.writeText(item.content);
      this.copied=item;
      setTimeout(()=>this.copied=undefined,1500);
    } catch { this.error='Clipboard unavailable. Select the text to copy it.'; }
    this.change.markForCheck();
  }
  regenerate() {
    if (this.running || this.notice) return;
    void this.send(true);
  }
  status?: Status;
  recovery='';
  private recoveryRequest=0;
  async showPrivacy(panel:HTMLDialogElement) {
    const request=++this.recoveryRequest;
    this.recovery='Checking restore history…';
    panel.showModal();
    try {
      const response=await fetch('/api/v1/recovery/status',{
        headers:{'X-Aether':'local'},cache:'no-store',signal:AbortSignal.timeout(8000)
      });
      if(!response.ok) throw Error();
      const {restored_at}=await response.json();
      if(request!==this.recoveryRequest) return;
      if(restored_at===null) this.recovery='No successful restore recorded for this database.';
      else if(typeof restored_at==='string' && Number.isFinite(Date.parse(restored_at))) {
        this.recovery='Last successful restore · '+new Date(restored_at).toLocaleString(undefined,{
          dateStyle:'medium',timeStyle:'long'
        });
      } else throw Error();
    } catch {
      if(request===this.recoveryRequest) this.recovery='Restore status unavailable. Reopen this panel to retry.';
    }
    this.change.markForCheck();
  }
  error = '';
  running = false;
  progress = '';
  controller = new AbortController();
  timer = setInterval(() => this.refresh(), 5000);

  change = inject(ChangeDetectorRef);
  constructor() { void this.refresh(); void this.loadHistory(); }
  ngOnDestroy() { clearInterval(this.timer); this.controller.abort(); }

  get notice() {
    const s = this.status;
    if (!s) return 'Waiting for resource monitoring…';
    if (s.state === 'missing') return 'Model missing. Run the setup command in the README.';
    if (s.state !== 'ready') return 'Waiting for Ollama…';
    if (this.running) return '';
    if (s.queued) return 'Queue full · waiting for a slot';
    if (!s.metrics.allowed) return 'Paused · Requires ' + s.metrics.min_mb + ' MiB free and CPU below ' + s.metrics.max_cpu + '%.';
    return '';
  }

  async refresh() {
    try {
      const r = await fetch('/api/status');
      this.status = r.ok ? await r.json() : undefined;
    } catch { this.status = undefined; }
    this.change.markForCheck();
  }

  enter(event: KeyboardEvent) {
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.send();
  }

  async send(retry=false) {
    const thread = this.thread.nativeElement;
    if(!retry && !this.canSend) return;
    const command=retry?undefined:this.request;
    if(command) {
      this.error='';
      switch(command.kind) {
        case 'briefing': this.briefing.open(); break;
        case 'workspace': this.workspace.open(command.today,command.planner,command.review); break;
        case 'find': this.finder.find(command.query); break;
        case 'report': this.finder.openReport(command.choose); break;
        case 'library': this.finder.library.open(command.query,command.ask); break;
        case 'research': this.finder.library.open(command.query,false,true); break;
        case 'preview': this.finder.previewGroup(command.group,command.choose); break;
        case 'organizer': this.organizer.open(command.draft); break;
        case 'invalid': return;
      }
      this.current.draft='';
      return;
    }
    const draft=this.current.draft;
    const content = retry ? this.messages.at(-2)!.content : draft.trim().replace(/^\/chat\s+/i,'');
    if (!content || this.locked || this.notice) return;
    this.error = '';
    this.running = true;
    this.progress = 'Requesting generation…';
    this.controller = new AbortController();
    const previous = retry ? this.messages.splice(-2) : [];
    if (!retry) this.current.draft = '';
    this.follow = true;
    const chat=this.current;
    const reply: Message = {role:'assistant', content:'', mode:chat.mode};
    this.messages.push({role:'user', content, mode:chat.mode}, reply);
    const scroll = () => {
      this.change.markForCheck();
      requestAnimationFrame(() => { if(this.follow) thread.scrollTop = thread.scrollHeight; });
    };
    scroll();
    try {
      const r = await fetch('/api/chat', {
        method:'POST', signal:this.controller.signal,
        headers:{'Content-Type':'application/json','X-Aether':'local'},
        body: JSON.stringify({mode:chat.mode,preference:this.preference,
          project_link:chat.project_link || undefined,use_memory:!chat.temporary && !chat.project_link,
          messages:this.messages.slice(-12,-1).map(({role,content})=>({role,content:content.slice(0,12000)}))})
      });
      if (!r.ok || !r.body) throw Error('Request declined. Check model and resource availability.');
      this.progress = 'Generating…';
      this.change.markForCheck();
      let renderedAt = 0;
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) throw Error('Stream ended unexpectedly.');
        const lines = (pending + chunk.value).split('\n');
        pending = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line);
          if(event.route) {
            reply.route=event.route;
            this.progress='Generating…';
            this.change.markForCheck();
            continue;
          }
          if (event.memories) {
            reply.notes=event.memories;
            reply.fallback=event.fallback;
            this.change.markForCheck();
            continue;
          }
          if (event.state) {
            this.progress = event.state === 'queued' ? 'Queued…' : 'Generating…';
            this.change.markForCheck();
            continue;
          }
          if (event.error) throw Error(event.error);
          if (event.done) {
            if (!reply.content) throw Error('No answer received.');
            reply.html = markdown.render(reply.content);
            scroll();
            if (!chat.temporary) {
              this.syncing=true;
              try {
                const saved=await historyRequest<Summary>(chat.id ? '/'+chat.id+'/turns':'','POST',{
                  prompt:content,answer:reply.content,mode:chat.mode,
                  project_link:chat.id ? undefined : chat.project_link || undefined,
                  replace:retry,revision:chat.revision ?? 0
                });
                Object.assign(chat,saved);
                void this.memory.count();
                this.chats=[chat,...this.chats.filter(c=>c!==chat)];
              } catch(e) {
                this.error='Reply was not saved. '+String(e);
                if (retry) this.messages.splice(-2,2,...previous);
                else {
                  const original=chat.title;
                  chat.title=(original || content.slice(0,60))+' (unsaved)';
                  chat.temporary=true;
                  if(chat.id) this.chats.push({...blankChat(),id:chat.id,title:original,revision:chat.revision});
                  chat.id=undefined;
                }
              } finally { this.syncing=false; }
            }
            return;
          }
          reply.content += event.delta;
          if (performance.now() - renderedAt < 75) continue;
          renderedAt = performance.now();
          reply.html = markdown.render(reply.content);
          scroll();
        }
      }
    } catch (e) {
      if (reply.content) reply.html = markdown.render(reply.content);
      this.error = this.controller.signal.aborted ? 'Stopped' : String(e);
      if (retry || !reply.content || !this.current.temporary) {
        this.messages.splice(-2,2,...previous);
        if (!retry && !this.current.draft) this.current.draft = draft;
      }
    } finally {
      this.running = false;
      this.change.markForCheck();
      void this.refresh();
    }
  }
}

bootstrapApplication(Companion);
