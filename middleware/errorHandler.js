const logger = require('../utils/logger');
const { AppError } = require('../utils/errors');

/**
 * Global Express error handler.
 * Converts known AppErrors to structured JSON responses.
 */
function errorHandler(err, req, res, next) {
  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    return res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_KEY',
        message: `Duplicate value for field: ${field}`,
        field
      }
    });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map(e => ({
      field: e.path,
      message: e.message
    }));
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Database validation failed',
        details
      }
    });
  }

  // Known operational errors (AppError subclasses)
  if (err instanceof AppError || err.isOperational) {
    logger.warn('Operational error', {
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
      path: req.path
    });

    return res.status(err.statusCode || 400).json({
      success: false,
      error: {
        code: err.code || 'ERROR',
        message: err.message,
        ...(err.details && { details: err.details }),
        ...(err.idempotencyKey && { idempotencyKey: err.idempotencyKey })
      }
    });
  }

  // Unexpected errors
  logger.error('Unexpected server error', {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  });

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred'
    }
  });
}

/**
 * 404 handler for unknown routes.
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`
    }
  });
}

module.exports = { errorHandler, notFoundHandler };
