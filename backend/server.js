/**
 * TaskFlow API Server — Supabase Edition
 * Express + Supabase (PostgreSQL) + JWT auth
 */

require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const morgan    = require('morgan');
const rateLimit = require('express-rate-limit');
const path      = require('path');

// Boot the Supabase client early — exits if env vars are missing
const supabase = require('./db');

const authRoutes      = require('./routes/auth');
const taskRoutes      = require('./routes/tasks');
const categoryRoutes  = require('./routes/categories');
const analyticsRoutes = require('./routes/analytics');
const { errorHandler } = require('./middleware/errorHandler');

const app  = express();
const PORT = process.env.PORT || 5000;

/* ── Security middleware ─────────────────────────────────────────────────── */
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin     : process.env.FRONTEND_URL || '*',
  methods    : ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max     : 200,
  message : { error: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

/* ── Body parsing ────────────────────────────────────────────────────────── */
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));

/* ── Request logging (dev only) ──────────────────────────────────────────── */
if (process.env.NODE_ENV === 'development') app.use(morgan('dev'));

/* ── Serve static frontend ───────────────────────────────────────────────── */
app.use(express.static(path.join(__dirname, '../frontend')));

/* ── Health check ────────────────────────────────────────────────────────── */
app.get('/api/health', async (_req, res) => {
  // Ping Supabase with a lightweight query
  const { error } = await supabase.from('categories').select('id').limit(1);
  res.json({
    status   : 'ok',
    database : error ? 'unreachable' : 'supabase',
    timestamp: new Date().toISOString(),
  });
});

/* ── API Routes ──────────────────────────────────────────────────────────── */
app.use('/api/auth',       authRoutes);
app.use('/api/tasks',      taskRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/analytics',  analyticsRoutes);

/* ── Catch-all → frontend ────────────────────────────────────────────────── */
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    return res.sendFile(path.join(__dirname, '../frontend/index.html'));
  }
  res.status(404).json({ error: `Route ${req.originalUrl} not found` });
});

/* ── Global error handler ────────────────────────────────────────────────── */
app.use(errorHandler);

/* ── Start ───────────────────────────────────────────────────────────────── */
app.listen(PORT, () => {
  console.log(`🚀  TaskFlow API  →  http://localhost:${PORT}`);
  console.log(`🗄   Database     →  Supabase (${process.env.SUPABASE_URL})`);
  console.log(`     Environment  →  ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
