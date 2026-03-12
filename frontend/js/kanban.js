/**
 * kanban.js — Drag-and-drop Kanban board
 */

let draggingId = null;

function renderKanban() {
  const tasks    = Store.state.tasks;
  const statuses = ['todo', 'in-progress', 'done'];
  const statusMap = { 'todo':'todo', 'in-progress':'in_progress', 'done':'completed' };
  const reverseMap = { 'todo':'todo', 'in_progress':'in-progress', 'completed':'done', 'in-progress':'in-progress' };

  statuses.forEach(colStatus => {
    // Match both formats: 'in-progress'/'in_progress', 'done'/'completed'
    const filtered = tasks.filter(t => {
      const s = t.status;
      if (colStatus === 'todo')        return s === 'todo';
      if (colStatus === 'in-progress') return s === 'in-progress' || s === 'in_progress';
      if (colStatus === 'done')        return s === 'done' || s === 'completed';
      return false;
    });

    const container = document.getElementById(`cards-${colStatus}`);
    const counter   = document.getElementById(`cnt-${colStatus}`);
    if (!container) return;

    counter.textContent = filtered.length;
    container.innerHTML = filtered.length
      ? filtered.map(t => UI.buildKanbanCard(t)).join('')
      : `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:12px">Drop tasks here</div>`;
  });
}

function onDragStart(e, id) {
  draggingId = id;
  e.dataTransfer.effectAllowed = 'move';
  setTimeout(() => {
    const el = document.querySelector(`.kanban-card[data-id="${id}"]`);
    if (el) el.classList.add('dragging');
  }, 0);
}

function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  e.currentTarget.classList.add('kanban-drop-target');
}

function onDrop(e, newColStatus) {
  e.preventDefault();
  document.querySelectorAll('.kanban-cards').forEach(c => c.classList.remove('kanban-drop-target'));
  if (!draggingId) return;

  const task = Store.state.tasks.find(t => (t._id || t.id) === draggingId);
  if (!task) { draggingId = null; return; }

  // Map display status to DB status
  const dbStatus = { 'todo':'todo', 'in-progress':'in_progress', 'done':'completed' }[newColStatus] || newColStatus;
  const currentDbStatus = task.status;

  if (currentDbStatus === dbStatus) { draggingId = null; return; }

  // Optimistic UI update
  task.status = dbStatus;
  renderKanban();
  renderDashboard();

  API.tasks.update(draggingId, { status: dbStatus })
    .then(res => {
      const updated = res.task || res;
      Store.upsertTask(updated);
      if (dbStatus === 'completed') {
        Store.recordCompletion();
        UI.showToast('✅ Task completed!', 'success');
      }
      renderKanban();
    })
    .catch(err => {
      UI.showToast('Error: ' + err.message, 'error');
      task.status = currentDbStatus;
      renderKanban();
    });

  draggingId = null;
}

document.addEventListener('dragleave', e => {
  if (e.target.classList?.contains('kanban-cards'))
    e.target.classList.remove('kanban-drop-target');
});
document.addEventListener('dragend', () => {
  document.querySelectorAll('.kanban-card.dragging').forEach(c => c.classList.remove('dragging'));
  document.querySelectorAll('.kanban-drop-target').forEach(c => c.classList.remove('kanban-drop-target'));
});
