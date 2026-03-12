/**
 * API Client
 * Thin wrapper around fetch() for all TaskFlow backend calls.
 * Falls back to localStorage demo mode when API is unavailable.
 */

const API_BASE = 'http://localhost:5000/api';

/* ── Core fetch wrapper ─────────────────────────────────────────────────────── */
async function apiFetch(path, options = {}) {
  const token = localStorage.getItem('tf_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
    ...options.headers,
  };

  try {
    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  } catch (err) {
    // If backend is not running, use demo mode
    if (err.message.includes('Failed to fetch') || err.message.includes('ERR_CONNECTION_REFUSED')) {
      console.warn('[API] Backend unreachable — using demo mode');
      return demoMode(path, options);
    }
    throw err;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   DEMO MODE — localStorage-based data store for offline use
   ══════════════════════════════════════════════════════════════════════════════ */
function demoMode(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body   = options.body ? JSON.parse(options.body) : null;

  // Lazy-init storage
  if (!localStorage.getItem('tf_tasks')) _seedDemoData();

  const getStore  = (k) => JSON.parse(localStorage.getItem(k) || '[]');
  const setStore  = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const makeId    = () => Math.random().toString(36).slice(2, 11);
  const now       = () => new Date().toISOString();

  /* AUTH */
  if (path === '/auth/login' && method === 'POST') {
    const users = getStore('tf_users');
    const user  = users.find(u => u.email === body.email);
    if (!user || body.password !== user._pw) throw new Error('Invalid email or password.');
    const token = 'demo_' + makeId();
    localStorage.setItem('tf_token', token);
    localStorage.setItem('tf_current_user', JSON.stringify(user));
    return { token, user };
  }

  if (path === '/auth/register' && method === 'POST') {
    const users = getStore('tf_users');
    if (users.find(u => u.email === body.email)) throw new Error('Email already in use.');
    const user = {
      id: makeId(), name: body.name, email: body.email, _pw: body.password,
      initials: body.name.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2),
      theme: 'light', streak: { current: 0, longest: 0 },
      productivityScore: 0, achievements: [],
    };
    users.push(user);
    setStore('tf_users', users);
    const token = 'demo_' + makeId();
    localStorage.setItem('tf_token', token);
    localStorage.setItem('tf_current_user', JSON.stringify(user));
    return { token, user };
  }

  if (path === '/auth/me') {
    const user = JSON.parse(localStorage.getItem('tf_current_user') || 'null');
    if (!user) throw new Error('Not authenticated.');
    return { user };
  }

  if (path === '/auth/profile' && method === 'PUT') {
    const user = JSON.parse(localStorage.getItem('tf_current_user'));
    const updated = { ...user, ...body };
    localStorage.setItem('tf_current_user', JSON.stringify(updated));
    const users = getStore('tf_users');
    setStore('tf_users', users.map(u => u.id === user.id ? updated : u));
    return { user: updated };
  }

  /* CATEGORIES */
  if (path === '/categories' && method === 'GET') {
    const cats  = getStore('tf_categories');
    const tasks = getStore('tf_tasks');
    const uid   = _currentUserId();
    const list  = cats.filter(c => c.user === uid).map(c => ({
      ...c,
      taskCount: tasks.filter(t => t.category === c._id).length,
    }));
    return { categories: list };
  }
  if (path === '/categories' && method === 'POST') {
    const cats = getStore('tf_categories');
    const cat  = { _id: makeId(), user: _currentUserId(), createdAt: now(), ...body };
    cats.push(cat);
    setStore('tf_categories', cats);
    return { category: cat };
  }
  if (path.startsWith('/categories/') && method === 'PUT') {
    const id   = path.split('/').pop();
    const cats = getStore('tf_categories').map(c => c._id === id ? { ...c, ...body } : c);
    setStore('tf_categories', cats);
    return { category: cats.find(c => c._id === id) };
  }
  if (path.startsWith('/categories/') && method === 'DELETE') {
    const id   = path.split('/').pop();
    const cats = getStore('tf_categories').filter(c => c._id !== id);
    setStore('tf_categories', cats);
    return { message: 'Category deleted.' };
  }

  /* TASKS */
  if (path.startsWith('/tasks') && method === 'GET') {
    const url    = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
    let tasks    = getStore('tf_tasks').filter(t => t.user === _currentUserId());
    const cats   = getStore('tf_categories');

    // Populate category
    tasks = tasks.map(t => ({
      ...t,
      category: cats.find(c => c._id === t.category) || null,
    }));

    // Filter
    if (url.get('status'))     tasks = tasks.filter(t => t.status   === url.get('status'));
    if (url.get('priority'))   tasks = tasks.filter(t => t.priority === url.get('priority'));
    if (url.get('pinned'))     tasks = tasks.filter(t => t.isPinned === true);
    if (url.get('overdue')==='true') {
      tasks = tasks.filter(t => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed');
    }
    if (url.get('dueToday')==='true') {
      const s = new Date(); s.setHours(0,0,0,0);
      const e = new Date(); e.setHours(23,59,59,999);
      tasks = tasks.filter(t => t.dueDate && new Date(t.dueDate) >= s && new Date(t.dueDate) <= e);
    }
    if (url.get('search')) {
      const q = url.get('search').toLowerCase();
      tasks = tasks.filter(t =>
        t.title.toLowerCase().includes(q) || (t.description||'').toLowerCase().includes(q)
      );
    }

    // Sort
    const sortBy = url.get('sortBy') || 'createdAt';
    const order  = url.get('order')  === 'asc' ? 1 : -1;
    tasks.sort((a, b) => {
      if (b.isPinned !== a.isPinned) return b.isPinned ? 1 : -1;
      const av = a[sortBy] || ''; const bv = b[sortBy] || '';
      return av < bv ? order : av > bv ? -order : 0;
    });

    return { tasks, pagination: { total: tasks.length, page: 1, pages: 1, limit: 100 } };
  }

  if (path === '/tasks' && method === 'POST') {
    const tasks = getStore('tf_tasks');
    const task  = {
      _id: makeId(), user: _currentUserId(),
      createdAt: now(), updatedAt: now(),
      subtasks: [], tags: [], isPinned: false, isRecurring: false, status: 'todo',
      priority: 'medium', ...body,
    };
    tasks.push(task);
    setStore('tf_tasks', tasks);
    const cats = getStore('tf_categories');
    return { task: { ...task, category: cats.find(c=>c._id===task.category)||null } };
  }

  if (path.match(/\/tasks\/[^/]+$/) && method === 'PUT') {
    const id    = path.split('/').pop();
    const tasks = getStore('tf_tasks').map(t =>
      t._id === id ? { ...t, ...body, updatedAt: now(),
        completedAt: body.status === 'completed' ? now() : t.completedAt } : t
    );
    setStore('tf_tasks', tasks);
    const task = tasks.find(t => t._id === id);
    const cats = getStore('tf_categories');
    return { task: { ...task, category: cats.find(c=>c._id===task.category)||null } };
  }

  if (path.match(/\/tasks\/[^/]+$/) && method === 'DELETE') {
    const id = path.split('/').pop();
    setStore('tf_tasks', getStore('tf_tasks').filter(t => t._id !== id));
    return { message: 'Task deleted.', id };
  }

  if (path === '/tasks/bulk' && method === 'PATCH') {
    let tasks = getStore('tf_tasks');
    const { ids, action, payload } = body;
    if (action === 'delete') {
      setStore('tf_tasks', tasks.filter(t => !ids.includes(t._id)));
    } else {
      const upd = {};
      if (action === 'complete') { upd.status = 'completed'; upd.completedAt = now(); }
      if (action === 'archive')  { upd.status = 'archived'; }
      if (action === 'pin')      { upd.isPinned = true; }
      if (action === 'unpin')    { upd.isPinned = false; }
      if (action === 'priority') { upd.priority = payload?.priority; }
      setStore('tf_tasks', tasks.map(t => ids.includes(t._id) ? { ...t, ...upd } : t));
    }
    return { message: `${ids.length} tasks updated.` };
  }

  /* ANALYTICS */
  if (path === '/analytics') {
    const tasks = getStore('tf_tasks').filter(t => t.user === _currentUserId());
    const now2  = new Date();

    const total       = tasks.length;
    const completed   = tasks.filter(t => t.status === 'completed').length;
    const inProgress  = tasks.filter(t => t.status === 'in_progress').length;
    const todo        = tasks.filter(t => t.status === 'todo').length;
    const overdue     = tasks.filter(t => t.dueDate && new Date(t.dueDate) < now2 && t.status !== 'completed').length;
    const ts = new Date(); ts.setHours(0,0,0,0); const te = new Date(); te.setHours(23,59,59,999);
    const dueToday = tasks.filter(t => t.dueDate && new Date(t.dueDate)>=ts && new Date(t.dueDate)<=te && t.status!=='completed').length;

    // Weekly
    const weekly = [];
    for (let i=6; i>=0; i--) {
      const d = new Date(); d.setDate(d.getDate()-i);
      const ds = new Date(d); ds.setHours(0,0,0,0);
      const de = new Date(d); de.setHours(23,59,59,999);
      weekly.push({
        date: ds.toISOString().split('T')[0],
        day : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][ds.getDay()],
        created  : tasks.filter(t => new Date(t.createdAt)>=ds && new Date(t.createdAt)<=de).length,
        completed: tasks.filter(t => t.completedAt && new Date(t.completedAt)>=ds && new Date(t.completedAt)<=de).length,
      });
    }

    const user = JSON.parse(localStorage.getItem('tf_current_user')||'{}');
    return {
      summary: { total, completed, inProgress, todo, overdue, dueToday, completionRate: total ? Math.round(completed/total*100) : 0 },
      weekly,
      priorityBreakdown: ['low','medium','high','urgent'].map(p => ({
        _id: p, count: tasks.filter(t => t.priority === p).length,
      })),
      categoryBreakdown: [],
      recentCompleted  : tasks.filter(t=>t.status==='completed').slice(-5).reverse(),
      productivityScore: user.productivityScore || 0,
      streak           : user.streak || { current: 0, longest: 0 },
    };
  }

  return {};
}

function _currentUserId() {
  const u = JSON.parse(localStorage.getItem('tf_current_user') || 'null');
  return u?.id || u?._id || 'demo';
}

function _seedDemoData() {
  const uid = 'demo_user';
  const demoUser = {
    id: uid, name: 'Alex Johnson', email: 'demo@taskflow.app', _pw: 'password123',
    initials: 'AJ', theme: 'light',
    streak: { current: 5, longest: 12 }, productivityScore: 340, achievements: [],
  };
  localStorage.setItem('tf_users', JSON.stringify([demoUser]));

  const catIds = { w: 'cat_work', p: 'cat_personal', h: 'cat_health', l: 'cat_learn', f: 'cat_finance' };
  const categories = [
    { _id: catIds.w, user: uid, name: 'Work',     color: '#0969da', icon: '💼' },
    { _id: catIds.p, user: uid, name: 'Personal', color: '#bf3989', icon: '🏠' },
    { _id: catIds.h, user: uid, name: 'Health',   color: '#1a7f37', icon: '💪' },
    { _id: catIds.l, user: uid, name: 'Learning', color: '#9a6700', icon: '📚' },
    { _id: catIds.f, user: uid, name: 'Finance',  color: '#6f42c1', icon: '💰' },
  ];
  localStorage.setItem('tf_categories', JSON.stringify(categories));

  const d  = (n) => { const dt = new Date(); dt.setDate(dt.getDate()+n); return dt.toISOString(); };
  const id = (n) => `task_demo_${n}`;
  const tasks = [
    { _id:id(1),  user:uid, title:'Finish Q3 product roadmap',         priority:'urgent', status:'in_progress', category:catIds.w, dueDate:d(1),  isPinned:true,  description:'Complete the product roadmap for Q3 and share with stakeholders.', subtasks:[{_id:'st1',title:'Draft outline',completed:true},{_id:'st2',title:'Add milestones',completed:false}], createdAt:d(-3), updatedAt:d(-1) },
    { _id:id(2),  user:uid, title:'Review pull requests',               priority:'high',   status:'todo',        category:catIds.w, dueDate:d(0),  isPinned:false, description:'Review open PRs from the engineering team.',                        subtasks:[], createdAt:d(-2), updatedAt:d(-2) },
    { _id:id(3),  user:uid, title:'Team standup meeting',                priority:'medium', status:'completed',   category:catIds.w, dueDate:d(-1), isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-4), updatedAt:d(-1), completedAt:d(-1) },
    { _id:id(4),  user:uid, title:'Update API documentation',           priority:'medium', status:'todo',        category:catIds.w, dueDate:d(3),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-1), updatedAt:d(-1) },
    { _id:id(5),  user:uid, title:'Morning run — 5km',                  priority:'medium', status:'completed',   category:catIds.h, dueDate:d(0),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-1), updatedAt:d(0),  completedAt:d(0)  },
    { _id:id(6),  user:uid, title:'Meal prep for the week',             priority:'low',    status:'todo',        category:catIds.h, dueDate:d(2),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-1), updatedAt:d(-1) },
    { _id:id(7),  user:uid, title:'Read: Atomic Habits ch.5',           priority:'low',    status:'in_progress', category:catIds.l, dueDate:d(4),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-2), updatedAt:d(-1) },
    { _id:id(8),  user:uid, title:'Complete TypeScript course',         priority:'high',   status:'todo',        category:catIds.l, dueDate:d(7),  isPinned:true,  description:'',                                                                   subtasks:[], createdAt:d(-3), updatedAt:d(-3) },
    { _id:id(9),  user:uid, title:'Pay electricity bill',               priority:'urgent', status:'todo',        category:catIds.f, dueDate:d(1),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-2), updatedAt:d(-2) },
    { _id:id(10), user:uid, title:'Review investment portfolio',        priority:'medium', status:'todo',        category:catIds.f, dueDate:d(5),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-4), updatedAt:d(-4) },
    { _id:id(11), user:uid, title:'Call parents',                       priority:'high',   status:'todo',        category:catIds.p, dueDate:d(0),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-1), updatedAt:d(-1) },
    { _id:id(12), user:uid, title:'Plan weekend trip',                  priority:'low',    status:'todo',        category:catIds.p, dueDate:d(6),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-2), updatedAt:d(-2) },
    { _id:id(13), user:uid, title:'Write project proposal',             priority:'high',   status:'todo',        category:catIds.w, dueDate:d(-2), isPinned:false, description:'Overdue — demo task',                                               subtasks:[], createdAt:d(-5), updatedAt:d(-5) },
    { _id:id(14), user:uid, title:'Deploy backend to production',       priority:'urgent', status:'in_progress', category:catIds.w, dueDate:d(2),  isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-1), updatedAt:d(-1) },
    { _id:id(15), user:uid, title:'Buy groceries',                      priority:'medium', status:'completed',   category:catIds.p, dueDate:d(-1), isPinned:false, description:'',                                                                   subtasks:[], createdAt:d(-2), updatedAt:d(-1), completedAt:d(-1) },
  ];
  localStorage.setItem('tf_tasks', JSON.stringify(tasks));
}

/* ── Public API surface ─────────────────────────────────────────────────────── */
const API = {
  // Auth
  login     : (data)       => apiFetch('/auth/login',   { method:'POST', body: JSON.stringify(data) }),
  register  : (data)       => apiFetch('/auth/register',{ method:'POST', body: JSON.stringify(data) }),
  getMe     : ()           => apiFetch('/auth/me'),
  updateProfile:(data)     => apiFetch('/auth/profile', { method:'PUT',  body: JSON.stringify(data) }),

  // Tasks
  getTasks  : (params='')  => apiFetch(`/tasks${params}`),
  getTask   : (id)         => apiFetch(`/tasks/${id}`),
  createTask: (data)       => apiFetch('/tasks',        { method:'POST', body: JSON.stringify(data) }),
  updateTask: (id, data)   => apiFetch(`/tasks/${id}`,  { method:'PUT',  body: JSON.stringify(data) }),
  deleteTask: (id)         => apiFetch(`/tasks/${id}`,  { method:'DELETE' }),
  bulkAction: (data)       => apiFetch('/tasks/bulk',   { method:'PATCH', body: JSON.stringify(data) }),

  // Categories
  getCategories  : ()         => apiFetch('/categories'),
  createCategory : (data)     => apiFetch('/categories',     { method:'POST', body: JSON.stringify(data) }),
  updateCategory : (id, data) => apiFetch(`/categories/${id}`,{ method:'PUT',  body: JSON.stringify(data) }),
  deleteCategory : (id)       => apiFetch(`/categories/${id}`,{ method:'DELETE' }),

  // Analytics
  getAnalytics: () => apiFetch('/analytics'),
};
