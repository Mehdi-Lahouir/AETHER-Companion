export const template = `
<div class="layout" [class.light]="light" [class.open]="sidebar" (keydown.escape)="closeMobile()">
  @if (sidebar) { <button class="scrim" aria-label="Close sidebar" (click)="sidebar=false"></button> }
  <nav aria-label="Conversations" [attr.inert]="!sidebar ? '' : null">
    <div class="brand">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <path fill="#ad9aff" d="M1 28 15 3h4L6 28z"/>
        <path fill="#826beb" d="M19 3 31 28h-6L16 9z"/>
        <path fill="#c6bbff" d="m9 28 6-11h6z"/>
      </svg>AETHER
      <button class="icon" title="Collapse sidebar" (click)="sidebar=false"><ae-icon name="panel"/></button>
    </div>
    <button class="new" title="New chat" (click)="newChat()" [disabled]="locked">
      <ae-icon name="plus"/>New chat <kbd>Alt N</kbd>
    </button>
    <memory-center #memories (changed)="clearRecall()"/>
    <button class="memory-link" (click)="workspace.open()"><ae-icon name="plan"/>Workspace</button>
    <button class="memory-link" (click)="finder.open()"><ae-icon name="folder"/>Find files
      @if (finder.docs.length) { <small>{{finder.docs.length}}</small> }
    </button>
    <button class="memory-link" (click)="organizer.open()"><ae-icon name="folder"/>Organize files</button>
    <label class="search"><ae-icon name="search"/><input type="search" placeholder="Search chats" aria-label="Search chats"
      maxlength="200" [value]="query" (input)="search($any($event.target).value)"></label>
    <h2>Conversations</h2>
    @if (historyError) { <button (click)="loadHistory()">{{historyError}} · Retry</button> }
    <div class="history">
      @for (chat of filtered; track chat) {
        <div class="row" [class.selected]="chat===current">
          <button [disabled]="locked" (click)="select(chat)" [attr.aria-current]="chat===current">
            <ae-icon name="chat"/><span>@if(chat.project_title){<small>{{chat.project_title}} · </small>}{{chat.title || chat.messages[0]?.content || chat.draft || 'New chat'}}</span>
          </button>
          @if (chat.id) {
            <button title="Rename chat" class="icon remove" [disabled]="locked" (click)="target=chat;renameText=chat.title || '';edit.showModal()"><ae-icon name="pen"/></button>
          }
          @if (chat.id || chat.messages.length || chat.draft || chat.project_link) {
            <button title="Delete chat" class="icon remove" [disabled]="locked" (click)="target=chat; confirm.showModal()"><ae-icon name="trash"/></button>
          }
        </div>
      } @empty { <p>No matching chats</p> }
    </div>
    <div class="bottom">
      <button class="monitor" (click)="system.showModal()">
        <span><ae-icon name="pulse"/>Resources <small>{{status?.metrics?.mode || 'Offline'}}</small></span>
        @if (status; as s) {
          <span>CPU <b>{{s.metrics.cpu}}%</b></span>
          <div class="track"><div [style.width.%]="s.metrics.cpu"></div></div>
          <span>Free RAM <b>{{(s.metrics.free_mb/1024).toFixed(1)}} GiB</b></span>
        }
      </button>
      <button class="privacy" (click)="showPrivacy(dataPanel)"><ae-icon name="lock"/>Data &amp; privacy</button>
    </div>
  </nav>
  <main>
    <header>
      @if (!sidebar) { <button class="icon" title="Open sidebar" (click)="sidebar=true"><ae-icon name="panel"/></button> }
      <button class="model" title="Model routing" (click)="system.showModal()"><ae-icon name="chip"/>AETHER · {{preference}}<ae-icon name="down"/></button>
      <div class="tools">
        @if (messages.length) {
          <button class="icon" title="Export chat as JSON" [disabled]="locked" (click)="exportChat()"><ae-icon name="export"/></button>
        }
        <button title="System status" (click)="system.showModal()" class="status">
          <i [class.online]="status?.state==='ready'"></i>{{status?.state==='ready' ? 'Local' : status?.state || 'Checking'}}
        </button>
        <button class="icon" [title]="light ? 'Dark theme' : 'Light theme'" (click)="light=!light"><ae-icon [name]="light?'moon':'sun'"/></button>
        @if (!sidebar) { <button class="icon" title="New chat" [disabled]="locked" (click)="newChat()"><ae-icon name="plus"/></button> }
      </div>
    </header>
    <daily-briefing #daily (review)="workspace.open(false,false,true)"/>
    <div class="workspace" [class.empty]="!messages.length">
      <section #thread aria-label="Conversation" (scroll)="follow=thread.scrollHeight-thread.scrollTop-thread.clientHeight<70">
        @if (!messages.length) {
          <article>
            <ae-wave/>
            <h1>What’s on your mind?</h1>
            <p>Your private AI companion, running locally.</p>
          </article>
        }
        @for (item of messages; track item; let last=$last) {
          @if (item.role==='user') {
            <div class="you">{{item.content}}</div>
          } @else {
            <div class="assistant">
              <strong class="name"><ae-icon name="star"/>AETHER · {{item.mode}}</strong>
              @if (item.route; as route) {
                <small class="route-info">{{route.role}} · {{route.model}} · {{route.fallback?'Fallback · ':''}}{{route.reason}}</small>
              }
              @if (item.notes?.length) {
                <details class="recall"><summary>Saved notes supplied · {{item.notes?.length}}</summary>
                  @for (note of item.notes; track note) { <div>{{note}}</div> }
                </details>
              }
              @if (item.fallback) { <small>Semantic recall unavailable. Only local text matches may be used.</small> }
              @if (item.content) {
                <div class="answer" [innerHTML]="item.html"></div>
              } @else { <span role="status" class="progress">{{progress}}</span> }
              @if (!running || !last) {
                <div class="actions">
                  <button class="icon" title="Copy answer" (click)="copy(item)"><ae-icon [name]="copied===item?'check':'copy'"/></button>
                  @if(last) {
                    <button class="icon" title="Regenerate answer" [disabled]="!!notice" (click)="regenerate()"><ae-icon name="retry"/></button>
                  }
                </div>
              }
            </div>
          }
        }
      </section>
      <footer>
        @if (error || notice) { <p class="notice" role="status">{{error || notice}}</p> }
        <div class="retention">
          <button type="button" class="project-link" title="Project context" [disabled]="locked"
            (click)="contextPanel.open(current)">{{current.project_title || '+ Project'}}</button>
          @if (!messages.length) {
            <label><input type="checkbox" [checked]="current.temporary" (change)="current.temporary=$any($event.target).checked"> Temporary chat</label>
          }
          <span>{{current.temporary ? 'Cleared on reload' : syncing ? 'Syncing locally…' : 'Saves completed chats locally'}}</span>
        </div>
        <div class="box">
          @if (request; as action) {
            <div class="local-action" role="status">
              <ae-icon name="folder"/><span>{{action.label}} · Outside chat</span>
              <button type="button" (click)="current.draft='/chat '+current.draft;focus()">Use chat</button>
            </div>
          }
          <textarea #input rows="2" maxlength="4000" placeholder="Message AETHER…" aria-label="Message"
            [value]="current.draft" (input)="current.draft=input.value"
            (keydown.enter)="enter($event)"></textarea>
          <div class="controls">
            <select aria-label="Thinking mode" [disabled]="locked" (change)="current.mode=$any($event.target).value">
              @for (mode of modes; track mode) { <option [value]="mode" [selected]="mode===current.mode">{{mode}}</option> }
            </select>
            @if (status?.loaded; as m) { <small>{{m.vram_mb ? (m.vram_mb>=m.size_mb?'GPU':'CPU + GPU'):'CPU'}}</small> }
            <button type="button" class="icon" title="File shortcuts" (click)="shortcuts.showModal()"><ae-icon name="folder"/></button>
            <span class="hint">Shift + Enter for a new line</span>
            @if (running && !syncing) {
              <button class="send" title="Stop generation" (click)="controller.abort()"><ae-icon name="stop"/></button>
            } @else {
              <button class="send" [title]="request?.label || 'Send message'" [disabled]="!canSend" (click)="send()"><ae-icon [name]="request?'folder':'send'"/></button>
            }
          </div>
        </div>
        @if (!messages.length) {
          <div class="suggestions">
            @for (p of prompts; track p) {
              <button class="suggestion" (click)="current.draft=p.text; focus()"><ae-icon [name]="p.icon"/>{{p.label}}</button>
            }
          </div>
        }
      </footer>
    </div>
    <div class="footnote">AETHER can make mistakes. Check important information.</div>
  </main>
  <file-finder #finder (organizeOriginal)="organizer.open()"/>
  <personal-workspace #workspace (brief)="daily.open()"/>
  <project-context #contextPanel (changed)="error=''"/>
  <dialog #shortcuts aria-label="File shortcuts" class="shortcuts">
    <div class="title">File shortcuts<button class="icon" title="Close shortcuts" (click)="shortcuts.close()"><ae-icon name="close"/></button></div>
    <p>Try these in the message box. A folder icon shows when the request will stay outside chat.</p>
    <ul>
      <li>Find my files about solar panels</li>
      <li>Show me duplicate files in Downloads</li>
      <li>What should I work on today?</li>
      <li>Plan my day</li>
      <li>Search my library for invoices</li>
      <li>Ask my library when the contract expires</li>
      <li>Research my library: Compare the two project deadlines</li>
      <li>Organize my files by year</li>
      <li>Move report.pdf to Work</li>
      <li>Rename draft.txt to notes.txt</li>
    </ul>
    <small>Moves and renames require a connected organizer, a preview and approval. Use /chat to send a phrase as a regular message.</small>
  </dialog>
  <file-organizer #organizer (browse)="finder.open()"/>
  <dialog #dataPanel class="data-panel" aria-label="Data and privacy">
    <div class="title">Data &amp; privacy<button class="icon" title="Close privacy" (click)="dataPanel.close()"><ae-icon name="close"/></button></div>
    @if (dataPanel.open) {
      <p class="trust">{{status?.password_required===true ? 'Local password enabled.' : status?.password_required===false ? 'Local password off.' : 'Password status unavailable.'}} Use a trusted computer. Anyone with local API access can read or change saved records. AETHER does not encrypt live data or JSON downloads.</p>
      <section>
        <h3>This browser tab</h3>
        <p>{{current.temporary ? 'Temporary chat · Reload to discard messages.' : 'Local history · Completed chats are saved in Docker.'}} Drafts and finder selections clear on reload. Temporary chat still allows separate saves and file actions.</p>
        <div class="actions">
          <span role="status">{{finder.docs.length}} {{finder.sample?'sample ':''}}files selected</span>
          @if (finder.docs.length) { <button (click)="finder.clear()">Clear selection</button> }
        </div>
        <p>Daily reminders use browser storage. Turn off Daily reminder and save to remove the schedule.</p>
        <button (click)="dataPanel.close();daily.open()">Manage reminders</button>
      </section>
      <section>
        <h3>Saved in Docker · history database</h3>
        <p>Delete chat removes messages and linked memories. In Memory, reject suggestions or delete notes and their versions. Expiration stops recall.</p>
        <p>In Workspace, edit a project to delete it with its items and journal. In Document library, remove a snapshot to delete its saved text and embeddings. Originals and quotes in earlier chats remain.</p>
        <div class="actions">
          <button (click)="dataPanel.close();sidebar=true;memories.open()">Manage memory</button>
          <button (click)="dataPanel.close();workspace.open()">Manage projects</button>
          <button (click)="dataPanel.close();finder.library.open()">Manage snapshots</button>
        </div>
      </section>
      <section>
        <h3>Organizer access and activity</h3>
        <p>Disconnect session clears the browser code. To remove the Docker mount, follow the instructions in the enabled organizer. A separate organizer-history volume keeps paths and action receipts for recovery. There is no in-app journal deletion.</p>
        <button (click)="dataPanel.close();organizer.open()">Review organizer access</button>
      </section>
      <section>
        <h3>Recovery on this installation</h3>
        <p role="status">{{recovery}}</p>
        <small>Only completed imports with row counts checked appear here. Earlier versions, archive checks and drills in other Docker projects leave no record here.</small>
      </section>
      <section>
        <h3>Copies outside the app</h3>
        <p>Reload other tabs to clear stale results. Delete downloaded JSON files and file plans separately. Encrypted backups can restore deleted records. Keep a verified recovery copy before removing old archives.</p>
      </section>
    }
  </dialog>
  <dialog #system>
    <div class="title">System status<button class="icon" title="Close" (click)="system.close()"><ae-icon name="close"/></button></div>
    <button (click)="system.close();showPrivacy(dataPanel)"><ae-icon name="lock"/>Data &amp; privacy</button>
    @if (status; as s) {
      <label class="routing">Chat routing
        <select aria-label="Chat routing" [disabled]="locked" [value]="preference" (change)="preference=$any($event.target).value">
          <option value="auto">Automatic</option>
          <option value="general">Default model</option>
          <option value="coding">Coding</option>
          <option value="reasoning">Advanced reasoning</option>
        </select>
      </label>
      <small>Applies to chats in this tab. Automatic uses the latest prompt and thinking mode. Specialists fall back to the default when unavailable or over budget.</small>
      <p>Default <b>{{s.model}} · {{s.state}}</b></p>
      @if (s.specialists; as roles) {
        <p>Coding <b>{{roles.coding.model || 'Off'}}{{roles.coding.model ? (roles.coding.installed?' · installed':' · missing'):''}}</b></p>
        <p>Reasoning <b>{{roles.reasoning.model || 'Off'}}{{roles.reasoning.model ? (roles.reasoning.installed?' · installed':' · missing'):''}}</b></p>
      }
      @if (s.loaded) {<p>Loaded model <b>{{s.loaded.model}}</b></p>}
      <p>Inference <b>{{s.busy ? 'Busy' : s.loaded ? 'Loaded' : 'Idle'}}{{s.queued ? ' · 1 queued' : ''}}</b></p>
      <p>Model VRAM <b>{{s.loaded ? s.loaded.vram_mb+' MiB' : 'Unloaded'}}</b></p>
      <p>Docker VM CPU <b>{{s.metrics.cpu}}%</b></p>
      <p>Available RAM <b>{{s.metrics.free_mb}} MiB</b></p>
      <p>Governor <b>{{s.metrics.mode}}</b></p>
      <p>Admission <b>{{s.metrics.allowed ? 'Allowed' : 'Paused'}}</b></p>
      <small>Requires {{s.metrics.min_mb}} MiB free and CPU below {{s.metrics.max_cpu}}%. Configure the model and limits in .env.</small>
    } @else { <p>Monitoring unavailable</p> }
  </dialog>
  <dialog #edit>
    <form (submit)="$event.preventDefault();rename();edit.close()">
      <div class="title">Rename chat</div>
      <input aria-label="Chat title" maxlength="100" [value]="renameText" (input)="renameText=$any($event.target).value" required>
      <button type="button" (click)="edit.close()">Cancel</button>
      <button type="submit" [disabled]="!renameText.trim()">Save</button>
    </form>
  </dialog>
  <dialog #confirm>
    <div class="title">Delete this chat?</div>
    <p>This removes its local history, draft and linked memories. You cannot undo this.</p>
    <button (click)="confirm.close()">Cancel</button>
    <button class="danger" (click)="remove();confirm.close()">Delete</button>
  </dialog>
</div>`;
