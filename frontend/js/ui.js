/**
 * ui.js — Shared UI utilities: toasts, DOM builders, formatters
 */

window.UI = (() => {

  function showToast(msg, type = 'info', duration = 3200) {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateY(12px)';
      t.style.transition = 'opacity .2s, transform .2s';
      setTimeout(() => t.remove(), 220);
    }, duration);
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateShort(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function dueBadgeClass(iso, status) {
    if (!iso || status === 'done' || status === 'completed') return '';
    const diff = (new Date(iso) - new Date()) / (1000 * 60 * 60 * 24);
    if (diff < 0) return 'overdue';
    if (diff < 2) return 'soon';
    return '';
  }

  function priorityBadge(p) {
    const labels = { high: '↑ High', medium: '→ Mid', low: '↓ Low', urgent: '!! Urgent' };
    return `<span class="priority-badge priority-${p}">${labels[p] || p}</span>`;
  }

  function statusBadge(s) {
    const labels = { 'todo': 'To Do', 'in-progress': 'In Progress', 'in_progress': 'In Progress', 'done': 'Done', 'completed': 'Done' };
    const cls    = { 'todo': 'status-todo', 'in-progress': 'status-progress', 'in_progress': 'status-progress', 'done': 'status-done', 'completed': 'status-done' };
    return `<span class="status-badge ${cls[s] || ''}">${labels[s] || s}</span>`;
  }

  function catBadge(cat, categories = []) {
    if (!cat) return '';
    const name  = typeof cat === 'object' ? cat.name  : cat;
    const color = typeof cat === 'object' ? cat.color : (categories.find(c => c.name === name)?.color || '#8d96a0');
    const icon  = typeof cat === 'object' ? cat.icon  : (categories.find(c => c.name === name)?.icon  || '📁');
    return `<span class="cat-badge" style="color:${color}">${icon} ${name}</span>`;
  }

  function buildTaskCard(task, categories = [], opts = {}) {
    const id       = task._id || task.id;
    const status   = task.status;
    const isDone   = status === 'done' || status === 'completed';
    const dueClass = dueBadgeClass(task.due_date || task.dueDate, status);
    const overdue  = dueClass === 'overdue';
    const dueDate  = task.due_date || task.dueDate;
    const pinned   = task.is_pinned || task.pinned;
    // Resolve category — may be a populated object or just a name string
    const catDisplay = task.categories || task.category;

    let extraClass = '';
    if (pinned)  extraClass += ' pinned';
    if (isDone)  extraClass += ' done-task';
    if (overdue) extraClass += ' overdue-task';

    const subs    = task.subtasks || [];
    const subDone = subs.filter(s => s.completed).length;
    const subProgress = subs.length ? `
      <div class="subtask-progress">
        <div class="sub-bar-track"><div class="sub-bar-fill" style="width:${Math.round(subDone/subs.length*100)}%"></div></div>
        <span class="sub-bar-label">${subDone}/${subs.length}</span>
      </div>` : '';

    const tags = (task.tags || []).length
      ? `<div class="tag-list">${task.tags.map(tg => `<span class="tag">#${tg}</span>`).join('')}</div>` : '';

    const desc = task.description
      ? `<div class="task-desc">${escHtml(task.description.slice(0,80))}${task.description.length > 80 ? '…' : ''}</div>` : '';

    const selector = opts.selectable
      ? `<input type="checkbox" class="task-select" data-id="${id}" onclick="toggleSelect(event,'${id}')" />` : '';

    return `
      <div class="task-card${extraClass}" data-id="${id}">
        <div class="task-top">
          ${selector}
          <button class="task-check ${isDone ? 'checked' : ''}"
            onclick="toggleTaskDone(event,'${id}','${status}')"
            title="${isDone ? 'Mark incomplete' : 'Mark complete'}"></button>
          <div class="task-main" onclick="openTaskModal(null,'${id}')">
            <div class="task-title ${isDone ? 'done' : ''}">${pinned ? '📌 ' : ''}${escHtml(task.title)}</div>
            ${desc}
          </div>
          <div class="task-actions" onclick="event.stopPropagation()">
            <button class="task-btn ${pinned ? 'pin-active' : ''}" title="${pinned?'Unpin':'Pin'}" onclick="togglePin('${id}',${!!pinned})">📌</button>
            <button class="task-btn" title="Edit" onclick="openTaskModal(null,'${id}')">✏️</button>
            <button class="task-btn delete" title="Delete" onclick="deleteTask('${id}')">🗑️</button>
          </div>
        </div>
        <div class="task-meta">
          ${priorityBadge(task.priority)}
          ${statusBadge(status)}
          ${catDisplay ? catBadge(catDisplay, categories) : ''}
          ${dueDate ? `<span class="due-badge ${dueClass}">📅 ${formatDateShort(dueDate)}${dueClass==='overdue'?' · Overdue':dueClass==='soon'?' · Soon':''}</span>` : ''}
        </div>
        ${subProgress}
        ${tags}
      </div>`;
  }

  function buildKanbanCard(task) {
    const id      = task._id || task.id;
    const dueDate = task.due_date || task.dueDate;
    const pinned  = task.is_pinned || task.pinned;
    const dueClass = dueBadgeClass(dueDate, task.status);
    const subs    = task.subtasks || [];
    const subPct  = subs.length ? Math.round(subs.filter(s=>s.completed).length/subs.length*100) : 0;

    return `
      <div class="kanban-card" draggable="true" data-id="${id}"
           ondragstart="onDragStart(event,'${id}')"
           onclick="openTaskModal(null,'${id}')">
        <div class="kanban-card-title">${pinned?'📌 ':''}${escHtml(task.title)}</div>
        <div class="kanban-card-meta">
          ${priorityBadge(task.priority)}
          ${dueDate ? `<span class="due-badge ${dueClass}">📅 ${formatDateShort(dueDate)}</span>` : ''}
        </div>
        ${subs.length ? `<div class="sub-bar-track" style="margin-top:4px"><div class="sub-bar-fill" style="width:${subPct}%"></div></div>` : ''}
      </div>`;
  }

  function escHtml(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function populateCategorySelects(categories) {
    ['taskCategory','filterCategory'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const first = id === 'filterCategory'
        ? '<option value="">All Categories</option>'
        : '<option value="">None</option>';
      sel.innerHTML = first + categories.map(c =>
        `<option value="${c.id || c._id}">${c.icon} ${c.name}</option>`
      ).join('');
    });
  }

  function renderSidebarCategories(categories) {
    const nav = document.getElementById('categoriesNav');
    if (!nav) return;
    nav.innerHTML = categories.map(c => `
      <li>
        <button class="nav-item" onclick="filterByCategory('${c.id||c._id}')">
          <span style="color:${c.color}">${c.icon}</span>
          <span>${escHtml(c.name)}</span>
          ${c.task_count ? `<span class="nav-badge" style="background:${c.color}">${c.task_count}</span>` : ''}
        </button>
      </li>`).join('');
  }

  function skeleton(n = 3) {
    return Array(n).fill(0).map(() => `
      <div class="task-card" style="pointer-events:none">
        <div class="task-top">
          <div class="task-check"></div>
          <div class="task-main">
            <div style="height:12px;background:var(--border-default);border-radius:4px;width:60%"></div>
            <div style="height:10px;background:var(--border-subtle);border-radius:4px;width:40%;margin-top:6px"></div>
          </div>
        </div>
      </div>`).join('');
  }

  return {
    showToast, formatDate, formatDateShort, dueBadgeClass,
    priorityBadge, statusBadge, catBadge,
    buildTaskCard, buildKanbanCard, escHtml,
    populateCategorySelects, renderSidebarCategories, skeleton,
  };
})();
