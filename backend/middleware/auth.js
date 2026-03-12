/**
 * Auth Middleware
 * Verifies our JWT and loads the user row from Supabase.
 */

const jwt      = require('jsonwebtoken');
const supabase = require('../db');

const protect = async (req, res, next) => {
  try {
    // 1. Extract Bearer token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided. Authorisation denied.' });
    }
    const token = authHeader.split(' ')[1];

    // 2. Verify signature + expiry
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 3. Pull the user from Supabase (confirm they still exist)
    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, email, avatar, theme, streak_current, streak_longest, streak_last_active, productivity_score')
      .eq('id', decoded.id)
      .single();

    if (error || !user) {
      return res.status(401).json({ error: 'User no longer exists.' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired. Please log in again.' });
    }
    return res.status(401).json({ error: 'Invalid token.' });
  }
};

module.exports = { protect };