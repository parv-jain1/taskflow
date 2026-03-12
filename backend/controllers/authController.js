/**
 * Auth Controller — Supabase Edition
 * Uses our own JWT layer on top of Supabase; does NOT use Supabase Auth.
 * Passwords are hashed with bcryptjs and stored in the users table.
 */

const bcrypt           = require('bcryptjs');
const jwt              = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const supabase         = require('../db');
const { asyncHandler } = require('../middleware/errorHandler');

/* ── Helpers ─────────────────────────────────────────────────────────────── */
const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '7d',
  });

function publicUser(u) {
  return {
    id              : u.id,
    name            : u.name,
    email           : u.email,
    avatar          : u.avatar,
    theme           : u.theme,
    initials        : u.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2),
    streak          : { current: u.streak_current, longest: u.streak_longest },
    productivityScore: u.productivity_score,
  };
}

/* ── POST /api/auth/register ─────────────────────────────────────────────── */
const register = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

  const { name, email, password } = req.body;

  // Check duplicate email
  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('email', email.toLowerCase())
    .maybeSingle();

  if (existing) return res.status(409).json({ error: 'Email already in use.' });

  // Hash password
  const password_hash = await bcrypt.hash(password, 12);

  const { data: user, error } = await supabase
    .from('users')
    .insert({
      name,
      email       : email.toLowerCase(),
      password_hash,
      theme       : 'dark',
      streak_current: 0,
      streak_longest: 0,
      productivity_score: 0,
    })
    .select('id, name, email, avatar, theme, streak_current, streak_longest, productivity_score')
    .single();

  if (error) throw new Error(error.message);

  // Seed default categories for the new user
  await supabase.from('categories').insert([
    { user_id: user.id, name: 'Work',     color: '#0969da', icon: '💼' },
    { user_id: user.id, name: 'Personal', color: '#1a7f37', icon: '🏠' },
    { user_id: user.id, name: 'Health',   color: '#cf222e', icon: '🏃' },
    { user_id: user.id, name: 'Learning', color: '#bf8700', icon: '📚' },
    { user_id: user.id, name: 'Finance',  color: '#8250df', icon: '💰' },
  ]);

  res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
});

/* ── POST /api/auth/login ────────────────────────────────────────────────── */
const login = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

  const { email, password } = req.body;

  // Fetch user including the hash
  const { data: user, error } = await supabase
    .from('users')
    .select('id, name, email, avatar, theme, password_hash, streak_current, streak_longest, streak_last_active, productivity_score')
    .eq('email', email.toLowerCase())
    .maybeSingle();

  if (error || !user) return res.status(401).json({ error: 'Invalid email or password.' });

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

  // ── Streak logic ──────────────────────────────────────────────────────────
  const today    = new Date();
  const lastDate = user.streak_last_active ? new Date(user.streak_last_active) : null;
  let streakCurrent = user.streak_current;
  let streakLongest = user.streak_longest;

  if (lastDate) {
    const diffDays = Math.floor((today - lastDate) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) {
      streakCurrent += 1;
      if (streakCurrent > streakLongest) streakLongest = streakCurrent;
    } else if (diffDays > 1) {
      streakCurrent = 1;
    }
    // diffDays === 0 → same day, no change
  } else {
    streakCurrent = 1;
  }

  await supabase
    .from('users')
    .update({
      streak_current    : streakCurrent,
      streak_longest    : streakLongest,
      streak_last_active: today.toISOString(),
    })
    .eq('id', user.id);

  user.streak_current = streakCurrent;
  user.streak_longest = streakLongest;

  res.json({ token: signToken(user.id), user: publicUser(user) });
});

/* ── GET /api/auth/me ────────────────────────────────────────────────────── */
const getMe = asyncHandler(async (req, res) => {
  res.json({ user: publicUser(req.user) });
});

/* ── PUT /api/auth/profile ───────────────────────────────────────────────── */
const updateProfile = asyncHandler(async (req, res) => {
  const { name, avatar, theme } = req.body;
  const updates = {};
  if (name   !== undefined) updates.name   = name;
  if (avatar !== undefined) updates.avatar = avatar;
  if (theme  !== undefined) updates.theme  = theme;

  const { data: user, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', req.user.id)
    .select('id, name, email, avatar, theme, streak_current, streak_longest, productivity_score')
    .single();

  if (error) throw new Error(error.message);
  res.json({ user: publicUser(user) });
});

module.exports = { register, login, getMe, updateProfile };
