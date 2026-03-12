/**
 * Global Error Handler & asyncHandler wrapper.
 * Supabase errors come back as { data, error } — this handles Express-level throws.
 */

const errorHandler = (err, req, res, _next) => {
  const statusCode = err.statusCode || 500;
  const message    = err.message    || 'Internal Server Error';

  console.error(`[ERROR] ${statusCode} — ${message}`);
  if (process.env.NODE_ENV === 'development') console.error(err.stack);

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

// Wraps async route handlers — any thrown error goes to errorHandler
const asyncHandler = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { errorHandler, asyncHandler };
