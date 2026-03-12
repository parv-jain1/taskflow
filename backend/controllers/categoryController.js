/**
 * Category Controller — Supabase Edition
 */

const supabase         = require('../db');
const { asyncHandler } = require('../middleware/errorHandler');

/* ── GET /api/categories ─────────────────────────────────────────────────── */
const getCategories = asyncHandler(async (req, res) => {
  // Fetch categories with a task count sub-query via Supabase's computed columns
  const { data: categories, error } = await supabase
    .from('categories')
    .select('*, tasks(count)')
    .eq('user_id', req.user.id)
    .order('name');

  if (error) throw new Error(error.message);

  // Supabase returns the count as tasks:[{count:N}]
  const result = (categories || []).map(c => ({
    _id       : c.id,
    ...c,
    task_count: c.tasks?.[0]?.count ?? 0,
    tasks: undefined,   // strip the raw aggregate
  }));

  res.json({ categories: result });
});

/* ── POST /api/categories ────────────────────────────────────────────────── */
const createCategory = asyncHandler(async (req, res) => {
  const { name, color = '#0969da', icon = '📁', description = '' } = req.body;
  if (!name) return res.status(400).json({ error: 'Category name is required.' });

  const { data: category, error } = await supabase
    .from('categories')
    .insert({ user_id: req.user.id, name, color, icon, description })
    .select()
    .single();

  if (error) {
    // Unique constraint violation
    if (error.code === '23505') return res.status(409).json({ error: `Category "${name}" already exists.` });
    throw new Error(error.message);
  }

  res.status(201).json({ category });
});

/* ── PUT /api/categories/:id ─────────────────────────────────────────────── */
const updateCategory = asyncHandler(async (req, res) => {
  const { name, color, icon, description } = req.body;
  const updates = {};
  if (name        !== undefined) updates.name        = name;
  if (color       !== undefined) updates.color       = color;
  if (icon        !== undefined) updates.icon        = icon;
  if (description !== undefined) updates.description = description;

  const { data: category, error } = await supabase
    .from('categories')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .select()
    .single();

  if (error || !category) return res.status(404).json({ error: 'Category not found.' });
  res.json({ category });
});

/* ── DELETE /api/categories/:id ──────────────────────────────────────────── */
const deleteCategory = asyncHandler(async (req, res) => {
  // Verify ownership
  const { data: cat, error: fetchErr } = await supabase
    .from('categories')
    .select('id, name')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single();

  if (fetchErr || !cat) return res.status(404).json({ error: 'Category not found.' });

  // Null-out category_id on all linked tasks (don't delete the tasks)
  await supabase
    .from('tasks')
    .update({ category_id: null })
    .eq('category_id', cat.id)
    .eq('user_id', req.user.id);

  const { error } = await supabase
    .from('categories')
    .delete()
    .eq('id', cat.id);

  if (error) throw new Error(error.message);

  res.json({ message: `Category "${cat.name}" deleted. Tasks uncategorised.` });
});

module.exports = { getCategories, createCategory, updateCategory, deleteCategory };
