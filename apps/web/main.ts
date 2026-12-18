import 'zone.js';
import '@angular/compiler';
import { Component, OnDestroy, ViewChild, ElementRef, HostListener, ChangeDetectorRef, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import {Icon, Wave} from './visuals';
import {template} from './view';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';

const markdown = new MarkdownIt({
  html: false,
  highlight(code, language) {
    return hljs.getLanguage(language) ? hljs.highlight(code, {language}).value : '';
  }
}).disable(['image','link','autolink']);

type Chat = {messages: Message[]; draft: string};
type Message = { role: 'user' | 'assistant'; content: string; html?: string };
type Status = {
  model: string;
  state: 'ready' | 'missing' | 'offline';
  busy: boolean;
  queued: boolean;
  loaded: {size_mb: number; vram_mb: number} | null;
  metrics: { mode: string; cpu: number; free_mb: number; allowed: boolean; min_mb: number; max_cpu: number };
};

@Component({
  selector: 'companion-root',
  standalone: true,
  imports: [Icon, Wave],
  template
})
class Companion implements OnDestroy {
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
  current: Chat = {messages:[],draft:''};
  chats = [this.current];
  target?: Chat;
  copied?: Message;
  follow = true;

  get messages() { return this.current.messages; }
  get filtered() {
    const q = this.query.trim().toLowerCase();
    return this.chats.filter(c => !q || c.messages.some(m=>m.content.toLowerCase().includes(q)));
  }
  closeMobile() { if (this.narrow.matches) this.sidebar=false; }
  focus() { requestAnimationFrame(()=>this.input.nativeElement.focus()); }
  select(chat: Chat) {
    if (this.running) return;
    this.current = chat;
    this.error = '';
    this.closeMobile();
    this.follow = true;
    requestAnimationFrame(()=>this.thread.nativeElement.scrollTop=this.thread.nativeElement.scrollHeight);
  }
  newChat() {
    if (this.running) return;
    this.query = '';
    const blank = this.chats.find(c=>!c.messages.length && !c.draft);
    if (!blank) this.chats.unshift({messages:[],draft:''});
    this.select(blank || this.chats[0]);
    this.focus();
  }
  remove() {
    if (!this.target || this.running) return;
    this.chats = this.chats.filter(c=>c!==this.target);
    if (!this.chats.length) this.newChat();
    else if (this.current===this.target) this.select(this.chats[0]);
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
  error = '';
  running = false;
  progress = '';
  controller = new AbortController();
  timer = setInterval(() => this.refresh(), 5000);

  change = inject(ChangeDetectorRef);
  constructor() { void this.refresh(); }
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
    const content = retry ? this.messages.at(-2)!.content : this.current.draft.trim();
    if (!content || this.running || this.notice) return;
    this.error = '';
    this.running = true;
    this.progress = 'Requesting generation…';
    this.controller = new AbortController();
    const previous = retry ? this.messages.splice(-2) : [];
    if (!retry) this.current.draft = '';
    this.follow = true;
    const reply: Message = {role:'assistant', content:''};
    this.messages.push({role:'user', content}, reply);
    const scroll = () => {
      this.change.markForCheck();
      requestAnimationFrame(() => { if(this.follow) thread.scrollTop = thread.scrollHeight; });
    };
    scroll();
    try {
      const r = await fetch('/api/chat', {
        method:'POST', signal:this.controller.signal,
        headers:{'Content-Type':'application/json','X-Aether':'local'},
        body: JSON.stringify({messages:this.messages.slice(-12,-1).map(({role,content})=>({role,content}))})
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
      if (retry || !reply.content) {
        this.messages.splice(-2,2,...previous);
        if (!retry && !this.current.draft) this.current.draft = content;
      }
    } finally {
      this.running = false;
      this.change.markForCheck();
      void this.refresh();
    }
  }
}

bootstrapApplication(Companion);
