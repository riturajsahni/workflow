class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, details = null) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

class DuplicateRequestError extends AppError {
  constructor(idempotencyKey) {
    super(`Duplicate request detected for idempotency key: ${idempotencyKey}`, 409, 'DUPLICATE_REQUEST');
    this.idempotencyKey = idempotencyKey;
  }
}

class ExternalServiceError extends AppError {
  constructor(service, message) {
    super(`External service '${service}' failed: ${message}`, 502, 'EXTERNAL_API_FAILURE');
    this.service = service;
    this.retryable = true;
  }
}

class NotFoundError extends AppError {
  constructor(resource, id) {
    super(`${resource} with id '${id}' not found`, 404, 'NOT_FOUND');
  }
}

module.exports = {
  AppError,
  ValidationError,
  DuplicateRequestError,
  ExternalServiceError,
  NotFoundError
};
