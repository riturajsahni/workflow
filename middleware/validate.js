const Joi = require('joi');
const { ValidationError } = require('../utils/errors');

// Schema for the loan application workflow
const processRequestSchema = Joi.object({
  idempotencyKey: Joi.string().min(1).max(128).required()
    .messages({
      'string.empty': 'idempotencyKey cannot be empty',
      'any.required': 'idempotencyKey is required for duplicate prevention'
    }),

  applicantName: Joi.string().min(2).max(100).required(),

  age: Joi.number().integer().min(0).max(120).required(),

  annual_income: Joi.number().min(0).required(),

  employment_status: Joi.string()
    .valid('employed', 'self_employed', 'unemployed', 'retired', 'student')
    .required(),

  loan_amount: Joi.number().positive().required(),

  loan_purpose: Joi.string()
    .valid('home', 'auto', 'personal', 'business', 'education', 'medical', 'other')
    .required(),

  existing_debt: Joi.number().min(0).default(0),

  // Optional: if provided, used directly; otherwise fetched from mock credit API
  credit_score: Joi.number().integer().min(300).max(850).optional(),

  metadata: Joi.object().optional()
});

/**
 * Express middleware that validates POST /process request body.
 */
function validateProcessRequest(req, res, next) {
  const { error, value } = processRequestSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  if (error) {
    const details = error.details.map(d => ({
      field: d.path.join('.'),
      message: d.message
    }));

    return next(new ValidationError('Request validation failed', details));
  }

  req.body = value;
  next();
}

module.exports = { validateProcessRequest };
