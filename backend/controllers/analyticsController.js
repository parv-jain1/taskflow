/**
 * Analytics Controller — Supabase Edition
 * Uses Supabase select + filters to compute productivity stats.
 * No MongoDB aggregation pipelines — plain SQL-style queries.
 */

const supabase         = require('../db');
const { asyncHandler } = require('../middleware/errorHandler');

/* ── GET /api/analytics ───────────────────────────────────────────────────── */
const getAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.id;

  /* ── 1. Total task counts ──────────────────────────────────────────────── */
  const { count: total }      = await supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('user_id', userId).neq('is_template', true);
  const { count: completed }  = await supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'completed');
  const { count: inProgress } = await supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'in_progress');
  const { count: todo }       = await supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'todo');
  const { count: overdue }    = await supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('user_id', userId).neq('status', 'completed').lt('due_date', new Date().toISOString());

  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

  /* ── 2. Due today ──────────────────────────────────────────────────────── */
  const todayStart = new Date(); todayStart.setHours(0,0,0,0);
  const todayEnd   = new Date(); todayEnd.setHours(23,59,59,999);
  const { count: dueToday } = await supabase
    .from('tasks').select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .neq('status', 'completed')
    .gte('due_date', todayStart.toISOString())
    .lte('due_date', todayEnd.toISOString());

  /* ── 3. Weekly data (last 7 days, created vs completed) ─────────────────── */
  const weeklyData = [];
  for (let i = 6; i >= 0; i--) {
    const date  = new Date();
    date.setDate(date.getDate() - i);
    const start = new Date(date); start.setHours(0,0,0,0);
    const end   = new Date(date); end.setHours(23,59,59,999);

    const [{ count: created }, { count: completedDay }] = await Promise.all([
      supabase.from('tasks').select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString()),
      supabase.from('tasks').select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('completed_at', start.toISOString())
        .lte('completed_at', end.toISOString()),
    ]);

    weeklyData.push({
      date     : start.toISOString().split('T')[0],
      day      : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][start.getDay()],
      created  : created  ?? 0,
      completed: completedDay ?? 0,
    });
  }

  /* ── 4. Priority breakdown ─────────────────────────────────────────────── */
  // Pull all tasks for this user (non-template) and group client-side
  // (Supabase JS client doesn't expose GROUP BY natively — use small result set)
  const { data: allTasks } = await supabase
    .from('tasks')
    .select('priority, status')
    .eq('user_id', userId)
    .neq('is_template', true);

  const priMap = {};
  (allTasks || []).forEach(t => {
    priMap[t.priority] = (priMap[t.priority] || 0) + 1;
  });
  const priorityBreakdown = Object.entries(priMap).map(([priority, count]) => ({ priority, count }));

  /* ── 5. Category breakdown ─────────────────────────────────────────────── */
  const { data: catTasks } = await supabase
    .from('tasks')
    .select('category_id, status, categories(id,name,color)')
    .eq('user_id', userId)
    .not('category_id', 'is', null);

  const catMap = {};
  (catTasks || []).forEach(t => {
    const catId = t.category_id;
    if (!catMap[catId]) {
      catMap[catId] = {
        id       : t.categories?.id,
        name     : t.categories?.name || 'Unknown',
        color    : t.categories?.color || '#8d96a0',
        count    : 0,
        completed: 0,
      };
    }
    catMap[catId].count++;
    if (t.status === 'completed') catMap[catId].completed++;
  });
  const categoryBreakdown = Object.values(catMap);

  /* ── 6. Recent completions ─────────────────────────────────────────────── */
  const { data: recentCompleted } = await supabase
    .from('tasks')
    .select('id, title, priority, completed_at, categories(name,color)')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(5);

  /* ── 7. User gamification stats ────────────────────────────────────────── */
  const { data: userData } = await supabase
    .from('users')
    .select('productivity_score, streak_current, streak_longest')
    .eq('id', userId)
    .single();

  res.json({
    summary: {
      total, completed, inProgress, todo, overdue, dueToday, completionRate,
    },
    weekly           : weeklyData,
    priorityBreakdown,
    categoryBreakdown,
    recentCompleted  : recentCompleted || [],
    productivityScore: userData?.productivity_score ?? 0,
    streak: {
      current: userData?.streak_current ?? 0,
      longest: userData?.streak_longest ?? 0,
    },
  });
});

module.exports = { getAnalytics };
