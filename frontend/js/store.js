/**
 * store.js — Central reactive state store
 */

window.Store = (() => {
  const state = {
    tasks:        [],
    categories:   [],
    currentView:  'dashboard',
    filters: { status: '', priority: '', category: '', sort: 'created_at', order: 'desc', search: '' },
    pagination:   { page: 1, limit: 20, total: 0, pages: 1 },
    calendarDate: new Date(),
    analytics:    null,
    notifications: JSON.parse(localStorage.getItem('tf_notifs') || '[]'),
    prefs: {
      theme:           localStorage.getItem('tf_theme') || 'dark',
      reminders:       localStorage.getItem('tf_reminders') === 'true',
      defaultPriority: localStorage.getItem('tf_defaultPriority') || 'medium',
    },
    streak: parseInt(localStorage.getItem('tf_streak') || '0'),
  };

  const listeners = {};
  function on(event, fn)  { (listeners[event] = listeners[event] || []).push(fn); }
  function emit(event, d) { (listeners[event] || []).forEach(fn => fn(d)); }

  function getTodayTasks() {
    const s = new Date(); s.setHours(0,0,0,0);
    const e = new Date(); e.setHours(23,59,59,999);
    return state.tasks.filter(t => t.due_date && new Date(t.due_date) >= s && new Date(t.due_date) <= e);
  }

  function getOverdueTasks() {
    const now = new Date();
    return state.tasks.filter(t => t.due_date && new Date(t.due_date) < now && t.status !== 'done' && t.status !== 'completed');
  }

  function getUpcomingTasks(days = 7) {
    const s = new Date(); s.setHours(23,59,59,999);
    const e = new Date(); e.setDate(e.getDate() + days); e.setHours(23,59,59,999);
    return state.tasks.filter(t => t.due_date && new Date(t.due_date) > s && new Date(t.due_date) <= e);
  }

  function getTasksForDate(date) {
    const s = new Date(date); s.setHours(0,0,0,0);
    const e = new Date(date); e.setHours(23,59,59,999);
    return state.tasks.filter(t => t.due_date && new Date(t.due_date) >= s && new Date(t.due_date) <= e);
  }

  function getStats() {
    const tasks      = state.tasks;
    const total      = tasks.length;
    const completed  = tasks.filter(t => t.status === 'done' || t.status === 'completed').length;
    const inProgress = tasks.filter(t => t.status === 'in-progress' || t.status === 'in_progress').length;
    const todo       = tasks.filter(t => t.status === 'todo').length;
    const overdue    = getOverdueTasks().length;
    const score      = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, todo, overdue, score };
  }

  function setTasks(list) {
    state.tasks = list;
    emit('tasks:changed', list);
    checkDeadlineNotifications();
  }

  function upsertTask(task) {
    const idx = state.tasks.findIndex(t => (t._id || t.id) === (task._id || task.id));
    if (idx >= 0) state.tasks[idx] = task;
    else state.tasks.unshift(task);
    emit('tasks:changed', state.tasks);
  }

  function removeTask(id) {
    state.tasks = state.tasks.filter(t => (t._id || t.id) !== id);
    emit('tasks:changed', state.tasks);
  }

  function setCategories(list) {
    state.categories = list;
    emit('categories:changed', list);
  }

  function checkDeadlineNotifications() {
    if (!state.prefs.reminders) return;
    const overdue = getOverdueTasks();
    const soon = state.tasks.filter(t => {
      if (!t.due_date || t.status === 'done' || t.status === 'completed') return false;
      const diff = (new Date(t.due_date) - new Date()) / (1000 * 60 * 60);
      return diff >= 0 && diff <= 24;
    });
    const notifs = [
      ...overdue.map(t => ({ id: t._id || t.id, msg: `Overdue: "${t.title}"`, type: 'danger', time: new Date().toISOString() })),
      ...soon.map(t   => ({ id: (t._id || t.id) + '_s', msg: `Due soon: "${t.title}"`, type: 'warning', time: new Date().toISOString() })),
    ];
    if (notifs.length) {
      const existing = new Set(state.notifications.map(n => n.id));
      const novel = notifs.filter(n => !existing.has(n.id));
      state.notifications.unshift(...novel);
      if (state.notifications.length > 50) state.notifications.length = 50;
      localStorage.setItem('tf_notifs', JSON.stringify(state.notifications));
      emit('notifications:changed', state.notifications);
    }
  }

  function recordCompletion() {
    const lastDay = localStorage.getItem('tf_lastComplete');
    const today   = new Date().toDateString();
    if (lastDay === today) return;
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    state.streak = lastDay === yesterday.toDateString() ? state.streak + 1 : 1;
    localStorage.setItem('tf_streak', state.streak);
    localStorage.setItem('tf_lastComplete', today);
  }

  function setPref(key, val) {
    state.prefs[key] = val;
    localStorage.setItem('tf_' + key, val);
    emit('prefs:changed', { key, val });
  }

  return {
    state, on, emit,
    setTasks, upsertTask, removeTask, setCategories,
    getTodayTasks, getOverdueTasks, getUpcomingTasks, getTasksForDate, getStats,
    checkDeadlineNotifications, recordCompletion, setPref,
  };
})();
