/**
 * TaskFlow — Main Application Controller
 * Handles routing, state, all views, and UI interactions.
 */

/* ═══════════════════════════════════════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════════════════════════════════════ */
const State = {
  user        : null,
  tasks       : [],
  categories  : [],
  currentView : 'dashboard',
  filters     : { status: '', priority: '', category: '', search: '' },
  dragTask    : null,
  subtasksTemp: [],    // temp subtasks during modal edit
};

/* ═══════════════════════════════════════════════════════════════════════════
   UTILITY HELPERS
   ═══════════════════════════════════════════════════════════════════════════ */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

function toast(msg, type = 'default', duration = 3000) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${escHtml(msg)}</span>`;
  $('#toastContainer').appendChild(el);
  setTimeout(() => {
    el.classList.add('fade-out');
    setTimeout(() => el.remove(), 350);
  }, duration);
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateFull(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric', year:'numeric' });
}

function isToday(iso) {
  if (!iso) return false;
  const d = new Date(iso); const n = new Date();
  return d.getDate()===n.getDate() && d.getMonth()===n.getMonth() && d.getFullYear()===n.getFullYear();
}

function isOverdue(iso, status) {
  if (!iso || status === 'completed') return false;
  return new Date(iso) < new Date();
}

function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h/24)}d ago`;
}

function priorityBadge(p) {
  const labels = { low:'Low', medium:'Medium', high:'High', urgent:'Urgent' };
  return `<span class="badge badge-${p}">${labels[p]||p}</span>`;
}

function statusBadge(s) {
  const labels = { todo:'To Do', in_progress:'In Progress', completed:'Done', archived:'Archived' };
  return `<span class="badge badge-${s}">${labels[s]||s}</span>`;
}

function catChip(cat) {
  if (!cat || typeof cat !== 'object') return '';
  return `<span class="cat-chip" style="color:${cat.color};border-color:${cat.color}20;background:${cat.color}15">${cat.icon||''} ${escHtml(cat.name)}</span>`;
}

function dueDateHtml(dueDate, status) {
  if (!dueDate) return '';
  const cls = isOverdue(dueDate, status) ? 'overdue' : isToday(dueDate) ? 'today' : '';
  return `<span class="task-due ${cls}">
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    ${formatDate(dueDate)}
  </span>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   AUTH
   ═══════════════════════════════════════════════════════════════════════════ */
async function tryAutoLogin() {
  const token = localStorage.getItem('tf_token');
  if (!token) return false;
  try {
    const { user } = await API.getMe();
    State.user = user;
    return true;
  } catch {
    localStorage.removeItem('tf_token');
    return false;
  }
}

function showAuth() {
  $('#authOverlay').classList.remove('hidden');
  $('#app').classList.add('hidden');
}

async function showApp() {
  $('#authOverlay').classList.add('hidden');
  $('#app').classList.remove('hidden');
  updateUserUI();
  await loadInitialData();
  navigateTo(State.currentView);
}

function updateUserUI() {
  const u = State.user;
  if (!u) return;
  const initials = u.initials || (u.name||'?').split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2);
  $('#sidebarAvatar').textContent   = initials;
  $('#headerAvatar').textContent    = initials;
  $('#sidebarName').textContent     = u.name || 'User';
  $('#sidebarScore').textContent    = `${u.productivityScore||0} pts`;

  // Apply theme
  const theme = u.theme || localStorage.getItem('tf_theme') || 'light';
  document.documentElement.setAttribute('data-theme', theme);
}

async function loadInitialData() {
  const [tasksData, catsData] = await Promise.all([
    API.getTasks(),
    API.getCategories(),
  ]);
  State.tasks      = tasksData.tasks || [];
  State.categories = catsData.categories || [];
  updateTodayBadge();
  populateCategorySelects();
}

function updateTodayBadge() {
  const count = State.tasks.filter(t =>
    t.dueDate && isToday(t.dueDate) && t.status !== 'completed'
  ).length;
  const badge = $('#todayBadge');
  badge.textContent = count || '';
}

/* ═══════════════════════════════════════════════════════════════════════════
   NAVIGATION
   ═══════════════════════════════════════════════════════════════════════════ */
function navigateTo(view) {
  State.currentView = view;

  // Update active nav item
  $$('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.view === view);
  });

  // Render view
  const main = $('#mainContent');
  switch (view) {
    case 'dashboard' : renderDashboard(main); break;
    case 'today'     : renderToday(main);     break;
    case 'tasks'     : renderTasks(main);     break;
    case 'kanban'    : renderKanban(main);    break;
    case 'calendar'  : renderCalendar(main);  break;
    case 'analytics' : renderAnalytics(main); break;
    case 'categories': renderCategories(main);break;
    case 'settings'  : renderSettings(main);  break;
    default: renderDashboard(main);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   DASHBOARD VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
function renderDashboard(el) {
  const tasks     = State.tasks;
  const total     = tasks.filter(t => t.status !== 'archived').length;
  const done      = tasks.filter(t => t.status === 'completed').length;
  const inProg    = tasks.filter(t => t.status === 'in_progress').length;
  const overdue   = tasks.filter(t => isOverdue(t.dueDate, t.status)).length;
  const todayList = tasks.filter(t => t.dueDate && isToday(t.dueDate) && t.status !== 'completed');
  const pinned    = tasks.filter(t => t.isPinned && t.status !== 'completed');
  const upcoming  = tasks
    .filter(t => t.dueDate && !isToday(t.dueDate) && !isOverdue(t.dueDate, t.status) && t.status !== 'completed')
    .sort((a,b)=> new Date(a.dueDate)-new Date(b.dueDate))
    .slice(0,5);

  const completionPct = total > 0 ? Math.round(done/total*100) : 0;
  const u = State.user || {};
  const streak = u.streak || { current: 0 };

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Good ${getGreeting()}, ${(u.name||'there').split(' ')[0]} 👋</h1>
        <p class="page-subtitle">${formatDateFull(new Date().toISOString())}</p>
      </div>
      <button class="btn btn-primary" id="newTaskBtn">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        New Task
      </button>
    </div>

    <!-- Stats -->
    <div class="stats-grid anim-stagger">
      ${statCard('📋', total,     'Total Tasks',    'bg-muted',     '')}
      ${statCard('✅', done,      'Completed',      'success-bg',   completionPct+'% done')}
      ${statCard('⚡', inProg,    'In Progress',    'accent-muted', '')}
      ${statCard('🔥', overdue,   'Overdue',        'danger-bg',    overdue>0?'Needs attention':'')}
      ${statCard('⭐', u.productivityScore||0, 'Score', 'warning-bg', '')}
      ${statCard('📅', todayList.length, 'Due Today', 'orange-bg', '')}
    </div>

    <div class="dashboard-grid">
      <div>
        <!-- Today's Tasks -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">
            <span class="card-title">Due Today</span>
            <button class="btn btn-ghost btn-sm" onclick="navigateTo('today')">View all</button>
          </div>
          <div class="card-body" style="padding:8px">
            ${todayList.length
              ? todayList.slice(0,5).map(t => renderTaskItem(t, true)).join('')
              : emptyState('🎉', 'All caught up!', 'No tasks due today.')}
          </div>
        </div>

        <!-- Pinned Tasks -->
        ${pinned.length ? `
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">
            <span class="card-title">📌 Pinned</span>
          </div>
          <div class="card-body" style="padding:8px">
            ${pinned.slice(0,4).map(t => renderTaskItem(t, true)).join('')}
          </div>
        </div>` : ''}

        <!-- Upcoming -->
        <div class="card">
          <div class="card-header">
            <span class="card-title">Upcoming</span>
          </div>
          <div class="card-body" style="padding:8px">
            ${upcoming.length
              ? upcoming.map(t => renderTaskItem(t, true)).join('')
              : emptyState('📅', 'Nothing coming up', 'Enjoy the break!')}
          </div>
        </div>
      </div>

      <div>
        <!-- Streak -->
        <div class="streak-widget" style="margin-bottom:16px">
          <div class="streak-flame">🔥</div>
          <div>
            <div class="streak-count">${streak.current}</div>
            <div class="streak-label">Day streak &bull; Best: ${streak.longest||0}</div>
          </div>
        </div>

        <!-- Progress -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header"><span class="card-title">Weekly Progress</span></div>
          <div class="card-body">
            ${renderMiniChart()}
          </div>
        </div>

        <!-- Completion Ring -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header"><span class="card-title">Completion Rate</span></div>
          <div class="card-body">
            <div style="display:flex;align-items:center;gap:16px;">
              <div>${renderDonut(completionPct)}</div>
              <div>
                <div style="font-family:'DM Mono',monospace;font-size:28px;font-weight:500;color:var(--text)">${completionPct}%</div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px">${done} of ${total} tasks done</div>
                <div style="margin-top:10px">
                  <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px"><span style="color:var(--text-muted)">Progress</span></div>
                  <div class="progress-bar" style="height:8px"><div class="progress-fill ${completionPct>=80?'success':completionPct>=50?'':'warning'}" style="width:${completionPct}%"></div></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Achievements -->
        <div class="card">
          <div class="card-header"><span class="card-title">Achievements</span></div>
          <div class="card-body">
            <div class="badges-grid">
              ${renderAchievementBadges(done, streak.current)}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  $('#newTaskBtn')?.addEventListener('click', () => openModal());
  attachTaskItemListeners(el);
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

function statCard(icon, value, label, bgVar, sub) {
  return `
    <div class="stat-card">
      <div class="stat-icon" style="background:var(--${bgVar})">${icon}</div>
      <div class="stat-body">
        <div class="stat-value">${value}</div>
        <div class="stat-label">${label}</div>
        ${sub ? `<div class="stat-delta">${sub}</div>` : ''}
      </div>
    </div>`;
}

function emptyState(icon, title, desc) {
  return `<div class="empty-state">
    <div class="empty-state-icon">${icon}</div>
    <div class="empty-state-title">${title}</div>
    <div class="empty-state-desc">${desc}</div>
  </div>`;
}

function renderMiniChart() {
  const tasks  = State.tasks;
  const days   = [];
  for (let i=6; i>=0; i--) {
    const d = new Date(); d.setDate(d.getDate()-i);
    const ds = new Date(d); ds.setHours(0,0,0,0);
    const de = new Date(d); de.setHours(23,59,59,999);
    const done = tasks.filter(t => t.completedAt && new Date(t.completedAt)>=ds && new Date(t.completedAt)<=de).length;
    days.push({ day:['S','M','T','W','T','F','S'][ds.getDay()], done });
  }
  const max = Math.max(...days.map(d=>d.done), 1);
  return `
    <div class="bar-chart">
      ${days.map(d=>`
        <div class="bar-group">
          <div class="bar-col completed" style="height:${Math.max(4, Math.round(d.done/max*120))}px" title="${d.done} completed"></div>
          <div class="bar-label">${d.day}</div>
        </div>`).join('')}
    </div>
    <div style="display:flex;gap:12px;margin-top:10px;font-size:11px;color:var(--text-muted)">
      <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:10px;background:var(--success);border-radius:2px;display:inline-block"></span> Completed</span>
    </div>`;
}

function renderDonut(pct) {
  const r = 40, c = 2*Math.PI*r;
  const dash = (pct/100)*c;
  return `
    <svg width="100" height="100" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--bg-muted)" stroke-width="10"/>
      <circle cx="50" cy="50" r="${r}" fill="none"
        stroke="var(--accent)" stroke-width="10"
        stroke-dasharray="${dash} ${c}"
        stroke-dashoffset="${c/4}"
        stroke-linecap="round"
        transform="rotate(-90 50 50)"
        style="transition:stroke-dasharray 0.6s ease"/>
    </svg>`;
}

function renderAchievementBadges(completedCount, streak) {
  const all = [
    { icon:'🌱', name:'First Step',  desc:'Complete 1 task',  unlocked: completedCount >= 1  },
    { icon:'⚡', name:'Momentum',    desc:'Complete 5 tasks',  unlocked: completedCount >= 5  },
    { icon:'🏆', name:'Achiever',    desc:'Complete 10 tasks', unlocked: completedCount >= 10 },
    { icon:'🔥', name:'On Fire',     desc:'3-day streak',      unlocked: streak >= 3          },
    { icon:'💎', name:'Diamond',     desc:'7-day streak',      unlocked: streak >= 7          },
    { icon:'🚀', name:'Rocket',      desc:'25 tasks done',     unlocked: completedCount >= 25 },
  ];
  return all.map(b => `
    <div class="badge-card ${b.unlocked?'':'locked'}" title="${b.desc}">
      <div class="badge-icon">${b.icon}</div>
      <div class="badge-name">${b.name}</div>
    </div>`).join('');
}

/* ═══════════════════════════════════════════════════════════════════════════
   TODAY VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
function renderToday(el) {
  const tasks = State.tasks.filter(t => t.dueDate && isToday(t.dueDate));
  const done  = tasks.filter(t => t.status === 'completed').length;
  el.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Today</h1>
        <p class="page-subtitle">${formatDateFull(new Date().toISOString())} &bull; ${done}/${tasks.length} complete</p>
      </div>
      <button class="btn btn-primary" id="newTaskBtn">+ New Task</button>
    </div>
    <div class="card">
      <div class="card-body" style="padding:8px">
        ${tasks.length
          ? `<div class="task-list">${tasks.map(t=>renderTaskItem(t)).join('')}</div>`
          : emptyState('🎉','Nothing due today','Create a task or enjoy your free day!')}
      </div>
    </div>`;
  $('#newTaskBtn')?.addEventListener('click', () => openModal({ dueDate: new Date().toISOString().split('T')[0] }));
  attachTaskItemListeners(el);
}

/* ═══════════════════════════════════════════════════════════════════════════
   TASKS VIEW (full list)
   ═══════════════════════════════════════════════════════════════════════════ */
function renderTasks(el) {
  el.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Tasks</h1>
        <p class="page-subtitle">${State.tasks.length} tasks total</p>
      </div>
      <button class="btn btn-primary" id="newTaskBtn">+ New Task</button>
    </div>

    <!-- Filters -->
    <div class="filter-bar">
      <span class="filter-label">Filter:</span>
      <select class="filter-select" id="fStatus">
        <option value="">All Status</option>
        <option value="todo">To Do</option>
        <option value="in_progress">In Progress</option>
        <option value="completed">Completed</option>
      </select>
      <select class="filter-select" id="fPriority">
        <option value="">All Priorities</option>
        <option value="urgent">Urgent</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select class="filter-select" id="fCategory">
        <option value="">All Categories</option>
        ${State.categories.map(c=>`<option value="${c._id}">${c.icon||''} ${escHtml(c.name)}</option>`).join('')}
      </select>
      <select class="filter-select" id="fSort">
        <option value="createdAt">Newest first</option>
        <option value="dueDate">Due date</option>
        <option value="priority">Priority</option>
        <option value="title">Title A–Z</option>
      </select>
    </div>

    <div class="card">
      <div class="card-body" style="padding:8px">
        <div class="task-list" id="taskListContainer">
          ${renderFilteredTasks()}
        </div>
      </div>
    </div>`;

  $('#newTaskBtn')?.addEventListener('click', () => openModal());
  attachTaskItemListeners(el);

  // Filter/sort listeners
  ['fStatus','fPriority','fCategory','fSort'].forEach(id => {
    $(`#${id}`)?.addEventListener('change', function() {
      const key = { fStatus:'status', fPriority:'priority', fCategory:'category', fSort:'sort' }[id];
      if (key === 'sort') State.filters.sortBy = this.value;
      else State.filters[key] = this.value;
      $('#taskListContainer').innerHTML = renderFilteredTasks();
      attachTaskItemListeners(el);
    });
  });

  // Set current filter values
  if ($('#fStatus'))   $('#fStatus').value   = State.filters.status   || '';
  if ($('#fPriority')) $('#fPriority').value = State.filters.priority || '';
  if ($('#fCategory')) $('#fCategory').value = State.filters.category || '';
}

function renderFilteredTasks() {
  let tasks = [...State.tasks];

  // Apply filters
  if (State.filters.status)   tasks = tasks.filter(t => t.status   === State.filters.status);
  if (State.filters.priority) tasks = tasks.filter(t => t.priority === State.filters.priority);
  if (State.filters.category) tasks = tasks.filter(t => {
    const catId = typeof t.category === 'object' ? t.category?._id : t.category;
    return catId === State.filters.category;
  });
  if (State.filters.search) {
    const q = State.filters.search.toLowerCase();
    tasks = tasks.filter(t =>
      t.title.toLowerCase().includes(q) || (t.description||'').toLowerCase().includes(q)
    );
  }

  // Sort
  const sortBy = State.filters.sortBy || 'createdAt';
  tasks.sort((a,b) => {
    if (b.isPinned !== a.isPinned) return b.isPinned ? 1 : -1;
    const av = a[sortBy]||''; const bv = b[sortBy]||'';
    return String(bv).localeCompare(String(av));
  });

  if (!tasks.length) return emptyState('📭','No tasks found','Try adjusting your filters.');
  return tasks.map(t => renderTaskItem(t)).join('');
}

/* ═══════════════════════════════════════════════════════════════════════════
   TASK ITEM HTML
   ═══════════════════════════════════════════════════════════════════════════ */
function renderTaskItem(t, compact = false) {
  const isDone = t.status === 'completed';
  const cat    = typeof t.category === 'object' ? t.category : State.categories.find(c=>c._id===t.category);
  return `
    <div class="task-item ${isDone?'completed':''} ${t.isPinned?'pinned':''}" data-id="${t._id}">
      <div class="task-check ${isDone?'checked':''}" data-check="${t._id}"></div>
      <div class="task-body">
        <div class="task-title">${escHtml(t.title)}</div>
        <div class="task-meta">
          ${priorityBadge(t.priority)}
          ${!compact ? statusBadge(t.status) : ''}
          ${cat ? catChip(cat) : ''}
          ${dueDateHtml(t.dueDate, t.status)}
          ${t.subtasks?.length ? `<span style="font-size:11px;color:var(--text-muted)">⬜ ${t.subtasks.filter(s=>s.completed).length}/${t.subtasks.length}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="btn-icon task-edit" data-id="${t._id}" title="Edit">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="btn-icon task-delete" data-id="${t._id}" title="Delete" style="color:var(--danger)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6m4-6v6"/><path d="M9 6V4h6v2"/></svg>
        </button>
      </div>
    </div>`;
}

function attachTaskItemListeners(ctx) {
  // Toggle complete
  $$(  '[data-check]', ctx).forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id   = btn.dataset.check;
      const task = State.tasks.find(t => t._id === id);
      if (!task) return;
      const newStatus = task.status === 'completed' ? 'todo' : 'completed';
      await updateTaskInline(id, { status: newStatus });
    });
  });

  // Edit
  $$('[data-id].task-item', ctx).forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.task-actions') || e.target.closest('[data-check]')) return;
      const id = el.dataset.id;
      openModal(State.tasks.find(t => t._id === id));
    });
  });

  $$('.task-edit', ctx).forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openModal(State.tasks.find(t => t._id === btn.dataset.id));
    });
  });

  // Delete
  $$('.task-delete', ctx).forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this task?')) return;
      await deleteTask(btn.dataset.id);
    });
  });
}

async function updateTaskInline(id, patch) {
  try {
    const { task } = await API.updateTask(id, patch);
    State.tasks = State.tasks.map(t => t._id === id ? { ...t, ...task } : t);
    updateTodayBadge();
    navigateTo(State.currentView);
  } catch(e) { toast(e.message, 'error'); }
}

async function deleteTask(id) {
  try {
    await API.deleteTask(id);
    State.tasks = State.tasks.filter(t => t._id !== id);
    toast('Task deleted', 'default');
    updateTodayBadge();
    navigateTo(State.currentView);
  } catch(e) { toast(e.message, 'error'); }
}

/* ═══════════════════════════════════════════════════════════════════════════
   KANBAN VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
function renderKanban(el) {
  const columns = [
    { id:'todo',        label:'To Do',       color:'var(--text-muted)' },
    { id:'in_progress', label:'In Progress', color:'var(--accent)'     },
    { id:'completed',   label:'Done',        color:'var(--success)'    },
  ];

  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Kanban Board</h1>
      <button class="btn btn-primary" id="newTaskBtn">+ New Task</button>
    </div>
    <div class="kanban-board">
      ${columns.map(col => {
        const colTasks = State.tasks.filter(t => t.status === col.id);
        return `
          <div class="kanban-col" data-col="${col.id}">
            <div class="kanban-col-header">
              <span class="kanban-col-title" style="color:${col.color}">${col.label}</span>
              <span class="kanban-col-count">${colTasks.length}</span>
            </div>
            <div class="kanban-tasks" id="col-${col.id}">
              ${colTasks.map(t => renderKanbanCard(t)).join('')}
            </div>
          </div>`;
      }).join('')}
    </div>`;

  $('#newTaskBtn')?.addEventListener('click', () => openModal());
  initKanbanDrag();
  // Edit on click
  $$('.kanban-card', el).forEach(card => {
    card.addEventListener('click', () => {
      openModal(State.tasks.find(t => t._id === card.dataset.id));
    });
  });
}

function renderKanbanCard(t) {
  const cat = typeof t.category === 'object' ? t.category : State.categories.find(c=>c._id===t.category);
  return `
    <div class="kanban-card" draggable="true" data-id="${t._id}">
      ${t.isPinned ? '<div style="font-size:11px;margin-bottom:4px">📌</div>' : ''}
      <div class="kanban-card-title">${escHtml(t.title)}</div>
      ${t.description ? `<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;line-height:1.4">${escHtml(t.description.slice(0,80))}${t.description.length>80?'…':''}</div>` : ''}
      <div class="kanban-card-meta">
        ${priorityBadge(t.priority)}
        ${cat ? catChip(cat) : ''}
        ${dueDateHtml(t.dueDate, t.status)}
      </div>
      ${t.subtasks?.length ? `
        <div style="margin-top:8px">
          <div class="progress-bar"><div class="progress-fill" style="width:${t.subtasks.filter(s=>s.completed).length/t.subtasks.length*100}%"></div></div>
          <div style="font-size:10px;color:var(--text-muted);margin-top:3px">${t.subtasks.filter(s=>s.completed).length}/${t.subtasks.length} subtasks</div>
        </div>` : ''}
    </div>`;
}

function initKanbanDrag() {
  const cards = $$('.kanban-card');
  const zones  = $$('.kanban-tasks');

  cards.forEach(card => {
    card.addEventListener('dragstart', e => {
      State.dragTask = card.dataset.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      zones.forEach(z => z.classList.remove('drag-over'));
    });
  });

  zones.forEach(zone => {
    zone.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      zones.forEach(z => z.classList.remove('drag-over'));
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', async e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const newStatus = zone.id.replace('col-','');
      const id = State.dragTask;
      if (!id) return;
      const task = State.tasks.find(t => t._id === id);
      if (!task || task.status === newStatus) return;
      await updateTaskInline(id, { status: newStatus });
      toast(`Moved to ${newStatus.replace('_',' ')}`, 'success');
    });
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   CALENDAR VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
let calMonth = new Date().getMonth();
let calYear  = new Date().getFullYear();

function renderCalendar(el) {
  const date     = new Date(calYear, calMonth, 1);
  const firstDay = date.getDay();
  const daysInMo = new Date(calYear, calMonth+1, 0).getDate();
  const today    = new Date();
  const monthName= date.toLocaleString('default', { month:'long', year:'numeric' });

  // Map tasks by date
  const tasksByDate = {};
  State.tasks.forEach(t => {
    if (!t.dueDate) return;
    const key = t.dueDate.split('T')[0];
    if (!tasksByDate[key]) tasksByDate[key] = [];
    tasksByDate[key].push(t);
  });

  const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  let daysHtml = '';

  // Preceding blanks
  for (let i=0; i<firstDay; i++) {
    daysHtml += '<div class="cal-day other-month"><div class="cal-date"></div></div>';
  }

  for (let d=1; d<=daysInMo; d++) {
    const dt     = new Date(calYear, calMonth, d);
    const key    = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayTs  = tasksByDate[key] || [];
    const isT    = dt.toDateString() === today.toDateString();
    daysHtml += `
      <div class="cal-day ${isT?'today':''} ${dayTs.length?'has-tasks':''}" data-date="${key}">
        <div class="cal-date">${d}</div>
        ${dayTs.slice(0,2).map(t=>`<div class="cal-task-dot">${escHtml(t.title)}</div>`).join('')}
        ${dayTs.length>2 ? `<div style="font-size:9px;color:var(--text-muted)">+${dayTs.length-2} more</div>` : ''}
      </div>`;
  }

  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Calendar</h1>
      <button class="btn btn-primary" id="newTaskBtn">+ New Task</button>
    </div>
    <div class="calendar-wrap">
      <div class="calendar-header">
        <button class="btn btn-ghost" id="calPrev">← Prev</button>
        <span class="calendar-month">${monthName}</span>
        <button class="btn btn-ghost" id="calNext">Next →</button>
      </div>
      <div class="calendar-grid">
        ${dayNames.map(d=>`<div class="cal-day-name">${d}</div>`).join('')}
        ${daysHtml}
      </div>
    </div>
    <div id="calDayPanel" style="margin-top:16px"></div>`;

  $('#newTaskBtn')?.addEventListener('click', () => openModal());
  $('#calPrev')?.addEventListener('click', () => { if(--calMonth<0){calMonth=11;calYear--;} renderCalendar(el); });
  $('#calNext')?.addEventListener('click', () => { if(++calMonth>11){calMonth=0;calYear++;} renderCalendar(el); });

  $$('.cal-day[data-date]', el).forEach(dayEl => {
    dayEl.addEventListener('click', () => {
      const date  = dayEl.dataset.date;
      const tasks = tasksByDate[date] || [];
      const panel = $('#calDayPanel');
      panel.innerHTML = `
        <div class="card">
          <div class="card-header">
            <span class="card-title">Tasks for ${formatDate(date)}</span>
            <button class="btn btn-primary btn-sm" onclick="openModal({dueDate:'${date}'})">+ Add</button>
          </div>
          <div class="card-body" style="padding:8px">
            ${tasks.length
              ? tasks.map(t => renderTaskItem(t)).join('')
              : emptyState('📅','No tasks','Nothing scheduled for this day.')}
          </div>
        </div>`;
      attachTaskItemListeners(panel);
    });
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   ANALYTICS VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
async function renderAnalytics(el) {
  el.innerHTML = `<div style="padding:40px;text-align:center"><div class="skeleton" style="height:24px;width:200px;margin:0 auto 8px"></div><div class="skeleton" style="height:16px;width:140px;margin:0 auto"></div></div>`;

  let data;
  try { data = (await API.getAnalytics()); } catch { data = {}; }

  const s = data.summary || {};
  const w = data.weekly  || [];
  const p = data.priorityBreakdown || [];

  const maxCreated   = Math.max(...w.map(d=>d.created), 1);
  const maxCompleted = Math.max(...w.map(d=>d.completed), 1);
  const maxBar       = Math.max(maxCreated, maxCompleted);

  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Analytics</h1>
    </div>

    <!-- Summary stats -->
    <div class="stats-grid anim-stagger" style="margin-bottom:20px">
      ${statCard('📋', s.total||0,          'Total Tasks',      'bg-muted',    '')}
      ${statCard('✅', s.completed||0,       'Completed',        'success-bg',  (s.completionRate||0)+'% rate')}
      ${statCard('⚡', s.inProgress||0,      'In Progress',      'accent-muted','')}
      ${statCard('⚠️', s.overdue||0,         'Overdue',          'danger-bg',   s.overdue>0?'Needs attention':'All good!')}
      ${statCard('📅', s.dueToday||0,        'Due Today',        'orange-bg',   '')}
      ${statCard('🏆', data.productivityScore||0, 'Score',       'warning-bg',  '')}
    </div>

    <div class="analytics-grid">
      <!-- Weekly bar chart -->
      <div class="card">
        <div class="card-header"><span class="card-title">Weekly Activity</span></div>
        <div class="card-body">
          <div class="bar-chart">
            ${w.map(d=>`
              <div class="bar-group">
                <div style="display:flex;align-items:flex-end;gap:2px;justify-content:center;flex:1">
                  <div class="bar-col created"   style="width:45%;height:${Math.max(4,Math.round(d.created  /maxBar*130))}px" title="${d.created} created"></div>
                  <div class="bar-col completed" style="width:45%;height:${Math.max(4,Math.round(d.completed/maxBar*130))}px" title="${d.completed} completed"></div>
                </div>
                <div class="bar-label">${d.day}</div>
              </div>`).join('')}
          </div>
          <div style="display:flex;gap:16px;margin-top:10px;font-size:11px;color:var(--text-muted)">
            <span><span style="display:inline-block;width:10px;height:10px;background:var(--accent);border-radius:2px"></span> Created</span>
            <span><span style="display:inline-block;width:10px;height:10px;background:var(--success);border-radius:2px"></span> Completed</span>
          </div>
        </div>
      </div>

      <!-- Priority breakdown -->
      <div class="card">
        <div class="card-header"><span class="card-title">By Priority</span></div>
        <div class="card-body">
          ${['urgent','high','medium','low'].map(pv => {
            const entry = p.find(x=>x._id===pv)||{count:0};
            const pct   = s.total ? Math.round(entry.count/s.total*100) : 0;
            const colors= {urgent:['danger','danger-bg'],high:['orange','orange-bg'],medium:['warning','warning-bg'],low:['success','success-bg']};
            const [col, bg] = colors[pv];
            return `
              <div style="margin-bottom:14px">
                <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                  <span class="badge badge-${pv}">${pv}</span>
                  <span style="font-family:'DM Mono',monospace;font-size:12px;color:var(--text-muted)">${entry.count} tasks</span>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="background:var(--${col});width:${pct}%"></div></div>
              </div>`;
          }).join('')}
        </div>
      </div>
    </div>

    <!-- Completion ring + streak -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:0">
      <div class="card">
        <div class="card-header"><span class="card-title">Completion Rate</span></div>
        <div class="card-body" style="display:flex;align-items:center;gap:20px">
          ${renderDonut(s.completionRate||0)}
          <div>
            <div style="font-family:'DM Mono',monospace;font-size:32px;font-weight:500">${s.completionRate||0}%</div>
            <div style="font-size:12px;color:var(--text-muted);">${s.completed||0} of ${s.total||0} tasks completed</div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Streak & Score</span></div>
        <div class="card-body">
          <div class="streak-widget" style="margin-bottom:12px">
            <div class="streak-flame">🔥</div>
            <div>
              <div class="streak-count">${(data.streak||{}).current||0}</div>
              <div class="streak-label">Day streak</div>
            </div>
          </div>
          <div style="font-size:13px;color:var(--text-muted)">Longest streak: <strong>${(data.streak||{}).longest||0} days</strong></div>
        </div>
      </div>
    </div>

    <!-- Achievements -->
    <div class="card" style="margin-top:20px">
      <div class="card-header"><span class="card-title">Achievements</span></div>
      <div class="card-body">
        <div class="badges-grid">
          ${renderAchievementBadges(s.completed||0, (data.streak||{}).current||0)}
        </div>
      </div>
    </div>
  `;
}

/* ═══════════════════════════════════════════════════════════════════════════
   CATEGORIES VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
function renderCategories(el) {
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Categories</h1>
      <button class="btn btn-primary" id="newCatBtn">+ New Category</button>
    </div>
    <div class="category-grid anim-stagger">
      ${State.categories.length
        ? State.categories.map(c => `
          <div class="category-card" data-cat="${c._id}">
            <div class="cat-icon">${c.icon||'📁'}</div>
            <div class="cat-info">
              <div class="cat-name" style="color:${c.color}">${escHtml(c.name)}</div>
              <div class="cat-count">${c.taskCount||0} tasks</div>
            </div>
            <div style="display:flex;gap:4px;opacity:0;transition:opacity 0.15s" class="cat-actions">
              <button class="btn-icon cat-delete" data-id="${c._id}" title="Delete" style="color:var(--danger)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6m4-6v6"/><path d="M9 6V4h6v2"/></svg>
              </button>
            </div>
          </div>`).join('')
        : emptyState('📁','No categories','Create categories to organize your tasks.')}
    </div>`;

  // Show actions on hover
  $$('.category-card', el).forEach(card => {
    card.addEventListener('mouseenter', () => {
      const actions = card.querySelector('.cat-actions');
      if (actions) actions.style.opacity = '1';
    });
    card.addEventListener('mouseleave', () => {
      const actions = card.querySelector('.cat-actions');
      if (actions) actions.style.opacity = '0';
    });
    card.addEventListener('click', (e) => {
      if (e.target.closest('.cat-actions')) return;
      State.filters.category = card.dataset.cat;
      navigateTo('tasks');
    });
  });

  $$('.cat-delete', el).forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this category? Tasks will be uncategorized.')) return;
      try {
        await API.deleteCategory(btn.dataset.id);
        State.categories = State.categories.filter(c => c._id !== btn.dataset.id);
        toast('Category deleted');
        renderCategories(el);
      } catch(e) { toast(e.message,'error'); }
    });
  });

  $('#newCatBtn')?.addEventListener('click', () => openCategoryModal(el));
}

function openCategoryModal(ctx) {
  const name  = prompt('Category name:');
  if (!name?.trim()) return;
  const color = prompt('Hex color (e.g. #0969da):', '#0969da') || '#0969da';
  const icon  = prompt('Icon emoji:', '📁') || '📁';
  API.createCategory({ name: name.trim(), color, icon })
    .then(({ category }) => {
      State.categories.push({ ...category, taskCount: 0 });
      populateCategorySelects();
      toast(`Category "${name}" created`,'success');
      renderCategories($('#mainContent'));
    })
    .catch(e => toast(e.message,'error'));
}

/* ═══════════════════════════════════════════════════════════════════════════
   SETTINGS VIEW
   ═══════════════════════════════════════════════════════════════════════════ */
function renderSettings(el) {
  const u     = State.user || {};
  const theme = document.documentElement.getAttribute('data-theme') === 'dark';

  el.innerHTML = `
    <div class="page-header"><h1 class="page-title">Settings</h1></div>

    <div style="max-width:620px">
      <div class="settings-section">
        <div class="settings-section-title">Profile</div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Display name</div>
            <div class="setting-desc">${escHtml(u.name||'')}</div>
          </div>
          <button class="btn btn-ghost" id="editNameBtn">Edit</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Email</div>
            <div class="setting-desc">${escHtml(u.email||'')}</div>
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">Appearance</div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Dark mode</div>
            <div class="setting-desc">Switch between light and dark themes</div>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="themeSettingToggle" ${theme?'checked':''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">Data</div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Clear all tasks</div>
            <div class="setting-desc">Permanently delete all your tasks</div>
          </div>
          <button class="btn btn-danger" id="clearTasksBtn">Clear</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Sign out</div>
            <div class="setting-desc">Sign out of your account</div>
          </div>
          <button class="btn btn-ghost" id="logoutSettingBtn">Sign out</button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">About</div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">TaskFlow</div>
            <div class="setting-desc">Version 1.0.0 — Modern task management</div>
          </div>
        </div>
      </div>
    </div>`;

  $('#themeSettingToggle')?.addEventListener('change', function() {
    const newTheme = this.checked ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('tf_theme', newTheme);
    API.updateProfile({ theme: newTheme }).catch(()=>{});
  });

  $('#editNameBtn')?.addEventListener('click', async () => {
    const name = prompt('New display name:', u.name);
    if (!name?.trim()) return;
    try {
      const { user } = await API.updateProfile({ name: name.trim() });
      State.user = user;
      updateUserUI();
      renderSettings(el);
      toast('Name updated','success');
    } catch(e) { toast(e.message,'error'); }
  });

  $('#clearTasksBtn')?.addEventListener('click', async () => {
    if (!confirm('Delete ALL tasks permanently? This cannot be undone.')) return;
    const ids = State.tasks.map(t => t._id);
    if (!ids.length) { toast('No tasks to delete'); return; }
    await API.bulkAction({ ids, action:'delete' });
    State.tasks = [];
    toast('All tasks deleted','warning');
    updateTodayBadge();
  });

  $('#logoutSettingBtn')?.addEventListener('click', logout);
}

/* ═══════════════════════════════════════════════════════════════════════════
   TASK MODAL
   ═══════════════════════════════════════════════════════════════════════════ */
function openModal(task = null) {
  const overlay = $('#taskModalOverlay');
  const isEdit  = task && task._id;

  $('#modalTitle').textContent  = isEdit ? 'Edit Task' : 'New Task';
  $('#modalSave').textContent   = isEdit ? 'Save Changes' : 'Create Task';
  $('#taskId').value            = task?._id || '';
  $('#taskTitle').value         = task?.title || '';
  $('#taskDesc').value          = task?.description || '';
  $('#taskPriority').value      = task?.priority || 'medium';
  $('#taskStatus').value        = task?.status || 'todo';
  $('#taskDueDate').value       = task?.dueDate ? task.dueDate.split('T')[0] : (task?.dueDate || '');
  $('#taskPinned').checked      = task?.isPinned || false;
  $('#taskRecurring').checked   = task?.isRecurring || false;

  // Category
  const catId = typeof task?.category === 'object' ? task?.category?._id : task?.category;
  $('#taskCategory').value = catId || '';

  // Subtasks
  State.subtasksTemp = (task?.subtasks || []).map(s => ({ ...s }));
  renderModalSubtasks();

  $('#modalDelete').classList.toggle('hidden', !isEdit);

  overlay.classList.remove('hidden');
  setTimeout(() => $('#taskTitle').focus(), 50);
}

function closeModal() {
  $('#taskModalOverlay').classList.add('hidden');
  State.subtasksTemp = [];
}

function renderModalSubtasks() {
  const list = $('#subtaskList');
  list.innerHTML = State.subtasksTemp.map((s, i) => `
    <div class="subtask-item">
      <input type="checkbox" ${s.completed?'checked':''} data-idx="${i}" class="sub-check" />
      <span>${escHtml(s.title)}</span>
      <span class="subtask-remove" data-idx="${i}">×</span>
    </div>`).join('');

  $$('.sub-check', list).forEach(cb => {
    cb.addEventListener('change', () => {
      State.subtasksTemp[+cb.dataset.idx].completed = cb.checked;
    });
  });
  $$('.subtask-remove', list).forEach(btn => {
    btn.addEventListener('click', () => {
      State.subtasksTemp.splice(+btn.dataset.idx, 1);
      renderModalSubtasks();
    });
  });
}

function populateCategorySelects() {
  $$('#taskCategory, #fCategory').forEach(sel => {
    if (!sel) return;
    const current = sel.value;
    const isFilter = sel.id === 'fCategory';
    sel.innerHTML = `<option value="">${isFilter?'All Categories':'No category'}</option>` +
      State.categories.map(c => `<option value="${c._id}">${c.icon||''} ${escHtml(c.name)}</option>`).join('');
    sel.value = current;
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   SAVE TASK
   ═══════════════════════════════════════════════════════════════════════════ */
async function saveTask() {
  const id    = $('#taskId').value;
  const title = $('#taskTitle').value.trim();
  if (!title) { toast('Title is required','error'); $('#taskTitle').focus(); return; }

  const data = {
    title,
    description : $('#taskDesc').value.trim(),
    priority    : $('#taskPriority').value,
    status      : $('#taskStatus').value,
    category    : $('#taskCategory').value || undefined,
    dueDate     : $('#taskDueDate').value || undefined,
    isPinned    : $('#taskPinned').checked,
    isRecurring : $('#taskRecurring').checked,
    subtasks    : State.subtasksTemp,
  };

  try {
    if (id) {
      const { task } = await API.updateTask(id, data);
      State.tasks = State.tasks.map(t => t._id === id ? task : t);
      toast('Task updated', 'success');
    } else {
      const { task } = await API.createTask(data);
      State.tasks.unshift(task);
      toast('Task created 🎉', 'success');
    }
    closeModal();
    updateTodayBadge();
    navigateTo(State.currentView);
  } catch(e) { toast(e.message, 'error'); }
}

/* ═══════════════════════════════════════════════════════════════════════════
   AUTH EVENT HANDLERS
   ═══════════════════════════════════════════════════════════════════════════ */
function logout() {
  localStorage.removeItem('tf_token');
  State.user = null;
  State.tasks = [];
  State.categories = [];
  showAuth();
}

/* ═══════════════════════════════════════════════════════════════════════════
   GLOBAL EVENT SETUP
   ═══════════════════════════════════════════════════════════════════════════ */
function setupEvents() {
  // Navigation
  $$('.nav-item').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigateTo(el.dataset.view); });
  });

  // Sidebar collapse (desktop)
  $('#sidebarCollapse')?.addEventListener('click', () => {
    $('#sidebar').classList.toggle('collapsed');
  });

  // Sidebar mobile toggle
  $('#sidebarMobileToggle')?.addEventListener('click', () => {
    $('#sidebar').classList.toggle('mobile-open');
  });

  // Close sidebar on outside click (mobile)
  document.addEventListener('click', (e) => {
    const sb = $('#sidebar');
    if (sb?.classList.contains('mobile-open') && !sb.contains(e.target) && !e.target.closest('#sidebarMobileToggle')) {
      sb.classList.remove('mobile-open');
    }
  });

  // Theme toggle (header)
  $('#themeToggle')?.addEventListener('click', () => {
    const current  = document.documentElement.getAttribute('data-theme');
    const newTheme = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('tf_theme', newTheme);
    API.updateProfile({ theme: newTheme }).catch(()=>{});
  });

  // Global search
  let searchTimer;
  $('#globalSearch')?.addEventListener('input', function() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      State.filters.search = this.value;
      if (this.value && State.currentView !== 'tasks') navigateTo('tasks');
      else if (State.currentView === 'tasks') {
        $('#taskListContainer').innerHTML = renderFilteredTasks();
        attachTaskItemListeners($('#mainContent'));
      }
    }, 250);
  });

  // Cmd+K focus search
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey||e.ctrlKey) && e.key==='k') { e.preventDefault(); $('#globalSearch')?.focus(); }
    if (e.key === 'Escape') closeModal();
  });

  // Modal
  $('#modalClose')?.addEventListener('click', closeModal);
  $('#modalCancel')?.addEventListener('click', closeModal);
  $('#modalSave')?.addEventListener('click', saveTask);
  $('#taskModalOverlay')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  // Modal delete
  $('#modalDelete')?.addEventListener('click', async () => {
    const id = $('#taskId').value;
    if (!id || !confirm('Delete this task?')) return;
    await deleteTask(id);
    closeModal();
  });

  // Subtask add
  $('#addSubtaskBtn')?.addEventListener('click', () => {
    const inp = $('#subtaskInput');
    if (!inp.value.trim()) return;
    State.subtasksTemp.push({ _id: Math.random().toString(36).slice(2), title: inp.value.trim(), completed: false });
    inp.value = '';
    renderModalSubtasks();
  });
  $('#subtaskInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('#addSubtaskBtn').click(); }
  });

  // Logout
  $('#logoutBtn')?.addEventListener('click', logout);

  // Auth
  $('#loginBtn')?.addEventListener('click', handleLogin);
  $('#registerBtn')?.addEventListener('click', handleRegister);
  $('#toRegister')?.addEventListener('click', (e) => { e.preventDefault(); switchAuthForm('register'); });
  $('#toLogin')?.addEventListener('click',    (e) => { e.preventDefault(); switchAuthForm('login'); });
  ['loginEmail','loginPassword','regName','regEmail','regPassword'].forEach(id => {
    $(`#${id}`)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if (['loginEmail','loginPassword'].includes(id)) handleLogin();
        else handleRegister();
      }
    });
  });
}

function switchAuthForm(which) {
  $('#loginForm').classList.toggle('active',    which==='login');
  $('#registerForm').classList.toggle('active', which==='register');
  $('#loginError').classList.add('hidden');
  $('#registerError').classList.add('hidden');
}

async function handleLogin() {
  const email    = $('#loginEmail').value.trim();
  const password = $('#loginPassword').value;
  const errEl    = $('#loginError');
  errEl.classList.add('hidden');
  if (!email || !password) { errEl.textContent='Please fill all fields.'; errEl.classList.remove('hidden'); return; }
  try {
    $('#loginBtn').textContent = 'Signing in…';
    const { token, user } = await API.login({ email, password });
    localStorage.setItem('tf_token', token);
    State.user = user;
    await showApp();
  } catch(e) {
    errEl.textContent = e.message;
    errEl.classList.remove('hidden');
  } finally { $('#loginBtn').textContent = 'Sign in'; }
}

async function handleRegister() {
  const name     = $('#regName').value.trim();
  const email    = $('#regEmail').value.trim();
  const password = $('#regPassword').value;
  const errEl    = $('#registerError');
  errEl.classList.add('hidden');
  if (!name||!email||!password) { errEl.textContent='Please fill all fields.'; errEl.classList.remove('hidden'); return; }
  try {
    $('#registerBtn').textContent = 'Creating…';
    const { token, user } = await API.register({ name, email, password });
    localStorage.setItem('tf_token', token);
    State.user = user;
    await showApp();
  } catch(e) {
    errEl.textContent = e.message;
    errEl.classList.remove('hidden');
  } finally { $('#registerBtn').textContent = 'Create account'; }
}

/* ═══════════════════════════════════════════════════════════════════════════
   BOOTSTRAP
   ═══════════════════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', async () => {
  // Apply saved theme before render
  const savedTheme = localStorage.getItem('tf_theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);

  setupEvents();

  const loggedIn = await tryAutoLogin();
  if (loggedIn) {
    await showApp();
  } else {
    showAuth();
  }
});
