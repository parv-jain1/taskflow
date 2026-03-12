/**
 * Task Controller — Supabase Edition
 * All queries use the Supabase JS client against PostgreSQL.
 *
 * Table layout:
 *   tasks     — main task rows
 *   subtasks  — child rows (task_id FK)
 *   categories — linked by category_id FK
 *
 * Subtasks are returned in the same response via a nested select:
 *   select('*, categories(id,name,color,icon), subtasks(*)')
 */

const supabase         = require('../db');
const { asyncHandler } = require('../middleware/errorHandler');

/* ── Helper: remap frontend field names to DB column names ────────────────── */
function mapFieldsToDB(fields) {
  const mapped = {};
  const remap = {
    category   : 'category_id',
    dueDate    : 'due_date',
    isPinned   : 'is_pinned',
    isRecurring: 'is_recurring',
    isTemplate : 'is_template',
  };
  // Only allow known DB columns
  const allowed = new Set([
    'title', 'description', 'priority', 'status',
    'category_id', 'due_date', 'is_pinned', 'is_template',
    'recurrence', 'tags', 'order',
  ]);
  for (const [key, val] of Object.entries(fields)) {
    const dbKey = remap[key] || key;
    if (allowed.has(dbKey) && val !== undefined) {
      mapped[dbKey] = val;
    }
  }
  // Convert empty string category_id to null
  if (mapped.category_id === '' || mapped.category_id === null) {
    mapped.category_id = null;
  }
  return mapped;
}

/* ── Helper: attach computed fields to a task row ─────────────────────────── */
function enrichTask(task) {
  const subs     = task.subtasks || [];
  const doneSubs = subs.filter(s => s.completed).length;

  // Map category from Supabase join (comes back as 'categories' object)
  const cat = task.categories || null;

  return {
    _id             : task.id,
    title           : task.title,
    description     : task.description,
    priority        : task.priority,
    status          : task.status,
    dueDate         : task.due_date,
    isPinned        : task.is_pinned,
    isRecurring     : !!task.recurrence,
    isTemplate      : task.is_template,
    tags            : task.tags || [],
    category        : cat ? { _id: cat.id, name: cat.name, color: cat.color, icon: cat.icon } : null,
    subtasks        : subs.map(s => ({ _id: s.id, title: s.title, completed: s.completed })),
    createdAt       : task.created_at,
    updatedAt       : task.updated_at,
    completedAt     : task.completed_at,
    subtask_progress: subs.length ? Math.round((doneSubs / subs.length) * 100) : null,
    is_overdue      : task.due_date && new Date(task.due_date) < new Date() && task.status !== 'completed',
  };
}

/* ── GET /api/tasks ───────────────────────────────────────────────────────── */
const getTasks = asyncHandler(async (req, res) => {
  const {
    status, priority, category_id, search,
    sort_by = 'created_at', order = 'desc',
    page = 1, limit = 50,
    pinned, overdue, due_today, is_template,
  } = req.query;

  let query = supabase
    .from('tasks')
    .select('*, categories(id,name,color,icon), subtasks(*)', { count: 'exact' })
    .eq('user_id', req.user.id);

  // ── Filters ──────────────────────────────────────────────────────────────
  if (status)      query = query.eq('status',      status);
  if (priority)    query = query.eq('priority',    priority);
  if (category_id) query = query.eq('category_id', category_id);
  if (is_template !== undefined) query = query.eq('is_template', is_template === 'true');
  if (pinned      === 'true')    query = query.eq('is_pinned', true);

  if (overdue === 'true') {
    query = query
      .lt('due_date', new Date().toISOString())
      .neq('status', 'completed');
  }

  if (due_today === 'true') {
    const start = new Date(); start.setHours(0,0,0,0);
    const end   = new Date(); end.setHours(23,59,59,999);
    query = query
      .gte('due_date', start.toISOString())
      .lte('due_date', end.toISOString());
  }

  if (search) {
    // PostgreSQL ilike for case-insensitive search across title + description
    query = query.or(`title.ilike.%${search}%,description.ilike.%${search}%`);
  }

  // ── Sort: pinned always floats first, then user's chosen field ────────────
  const ascending = order === 'asc';
  const validSorts = ['created_at','due_date','priority','title','updated_at'];
  const sortField  = validSorts.includes(sort_by) ? sort_by : 'created_at';

  query = query
    .order('is_pinned', { ascending: false })   // pinned tasks first
    .order(sortField,   { ascending });

  // ── Pagination ────────────────────────────────────────────────────────────
  const pageNum  = Math.max(1, parseInt(page));
  const pageSize = Math.min(100, parseInt(limit));
  const from     = (pageNum - 1) * pageSize;
  const to       = from + pageSize - 1;

  query = query.range(from, to);

  const { data: tasks, error, count } = await query;
  if (error) throw new Error(error.message);

  res.json({
    tasks     : (tasks || []).map(enrichTask),
    pagination: {
      page : pageNum,
      limit: pageSize,
      total: count ?? 0,
      pages: Math.ceil((count ?? 0) / pageSize),
    },
  });
});

/* ── GET /api/tasks/:id ───────────────────────────────────────────────────── */
const getTask = asyncHandler(async (req, res) => {
  const { data: task, error } = await supabase
    .from('tasks')
    .select('*, categories(id,name,color,icon), subtasks(*)')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single();

  if (error || !task) return res.status(404).json({ error: 'Task not found.' });
  res.json({ task: enrichTask(task) });
});

/* ── POST /api/tasks ──────────────────────────────────────────────────────── */
const createTask = asyncHandler(async (req, res) => {
  const { subtasks: subtaskData = [], ...taskFields } = req.body;

  // Remap frontend field names to DB columns
  const dbFields = mapFieldsToDB(taskFields);

  // Insert the main task row
  const { data: task, error: taskErr } = await supabase
    .from('tasks')
    .insert({ ...dbFields, user_id: req.user.id })
    .select('*, categories(id,name,color,icon)')
    .single();

  if (taskErr) throw new Error(taskErr.message);

  // Insert subtasks as child rows
  let subtasks = [];
  if (subtaskData.length > 0) {
    const rows = subtaskData.map(s => ({
      task_id  : task.id,
      title    : s.title,
      completed: s.completed ?? false,
    }));
    const { data, error: subErr } = await supabase.from('subtasks').insert(rows).select();
    if (subErr) throw new Error(subErr.message);
    subtasks = data;
  }

  res.status(201).json({ task: enrichTask({ ...task, subtasks }) });
});

/* ── PUT /api/tasks/:id ───────────────────────────────────────────────────── */
const updateTask = asyncHandler(async (req, res) => {
  const { subtasks: subtaskData, ...taskFields } = req.body;

  // Remap frontend field names to DB columns
  const dbFields = mapFieldsToDB(taskFields);

  // Update task row
  const { data: task, error: taskErr } = await supabase
    .from('tasks')
    .update({ ...dbFields, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .select('*, categories(id,name,color,icon)')
    .single();

  if (taskErr || !task) return res.status(404).json({ error: 'Task not found.' });

  // Award points when marking complete
  if (taskFields.status === 'completed') {
    const pts = { urgent: 40, high: 30, medium: 20, low: 10 }[task.priority] || 20;
    await supabase
      .from('users')
      .update({ productivity_score: req.user.productivity_score + pts })
      .eq('id', req.user.id);
  }

  // Sync subtasks: replace all if provided
  let subtasks = [];
  if (Array.isArray(subtaskData)) {
    await supabase.from('subtasks').delete().eq('task_id', task.id);
    if (subtaskData.length > 0) {
      const rows = subtaskData.map(s => ({
        task_id  : task.id,
        title    : s.title,
        completed: s.completed ?? false,
      }));
      const { data, error: subErr } = await supabase.from('subtasks').insert(rows).select();
      if (subErr) throw new Error(subErr.message);
      subtasks = data;
    }
  } else {
    // Return existing subtasks
    const { data } = await supabase.from('subtasks').select().eq('task_id', task.id);
    subtasks = data || [];
  }

  res.json({ task: enrichTask({ ...task, subtasks }) });
});

/* ── DELETE /api/tasks/:id ────────────────────────────────────────────────── */
const deleteTask = asyncHandler(async (req, res) => {
  // Subtasks are deleted via CASCADE in the DB schema
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user.id);

  if (error) return res.status(404).json({ error: 'Task not found.' });
  res.json({ message: 'Task deleted.', id: req.params.id });
});

/* ── PATCH /api/tasks/bulk ────────────────────────────────────────────────── */
const bulkAction = asyncHandler(async (req, res) => {
  const { ids, action, payload } = req.body;
  if (!Array.isArray(ids) || ids.length === 0 || !action) {
    return res.status(400).json({ error: 'ids (array) and action are required.' });
  }

  // Ensure all IDs belong to this user
  const baseQuery = supabase.from('tasks').in('id', ids).eq('user_id', req.user.id);

  if (action === 'delete') {
    const { error } = await baseQuery.delete();
    if (error) throw new Error(error.message);
    return res.json({ message: `${ids.length} tasks deleted.` });
  }

  const updates = {
    complete : { status: 'completed', completed_at: new Date().toISOString() },
    archive  : { status: 'archived' },
    pin      : { is_pinned: true },
    unpin    : { is_pinned: false },
    priority : { priority: payload?.priority },
  }[action];

  if (!updates) return res.status(400).json({ error: `Unknown action: ${action}` });

  const { error, count } = await supabase
    .from('tasks')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .in('id', ids)
    .eq('user_id', req.user.id);

  if (error) throw new Error(error.message);
  res.json({ message: `Tasks updated.` });
});

/* ── PATCH /api/tasks/:id/subtasks/:subtaskId ─────────────────────────────── */
const toggleSubtask = asyncHandler(async (req, res) => {
  // Verify task ownership first
  const { data: task, error: taskErr } = await supabase
    .from('tasks')
    .select('id')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single();

  if (taskErr || !task) return res.status(404).json({ error: 'Task not found.' });

  // Fetch current subtask state
  const { data: sub, error: subErr } = await supabase
    .from('subtasks')
    .select('id, completed')
    .eq('id', req.params.subtaskId)
    .eq('task_id', task.id)
    .single();

  if (subErr || !sub) return res.status(404).json({ error: 'Subtask not found.' });

  // Toggle
  await supabase
    .from('subtasks')
    .update({ completed: !sub.completed })
    .eq('id', sub.id);

  // Return the full task with updated subtasks
  const { data: fullTask } = await supabase
    .from('tasks')
    .select('*, categories(id,name,color,icon), subtasks(*)')
    .eq('id', task.id)
    .single();

  res.json({ task: enrichTask(fullTask) });
});

/* ── POST /api/tasks/:id/duplicate ───────────────────────────────────────── */
const duplicateTask = asyncHandler(async (req, res) => {
  const { data: original, error } = await supabase
    .from('tasks')
    .select('*, subtasks(*)')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single();

  if (error || !original) return res.status(404).json({ error: 'Task not found.' });

  const { id, created_at, updated_at, subtasks, ...fields } = original;

  const { data: copy, error: copyErr } = await supabase
    .from('tasks')
    .insert({ ...fields, title: `${fields.title} (copy)`, status: 'todo', is_pinned: false, completed_at: null })
    .select('*, categories(id,name,color,icon)')
    .single();

  if (copyErr) throw new Error(copyErr.message);

  let newSubs = [];
  if (subtasks && subtasks.length > 0) {
    const rows = subtasks.map(s => ({ task_id: copy.id, title: s.title, completed: false }));
    const { data } = await supabase.from('subtasks').insert(rows).select();
    newSubs = data || [];
  }

  res.status(201).json({ task: enrichTask({ ...copy, subtasks: newSubs }) });
});

module.exports = {
  getTasks, getTask, createTask, updateTask, deleteTask,
  bulkAction, toggleSubtask, duplicateTask,
};
