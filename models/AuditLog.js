const mongoose = require('mongoose');

const ruleEvaluationSchema = new mongoose.Schema({
  ruleId: String,
  field: String,
  operator: String,
  expectedValue: mongoose.Schema.Types.Mixed,
  actualValue: mongoose.Schema.Types.Mixed,
  passed: Boolean,
  action: String,
  message: String,
  severity: String
}, { _id: false });

const stageResultSchema = new mongoose.Schema({
  stageName: String,
  startedAt: Date,
  completedAt: Date,
  durationMs: Number,
  rulesEvaluated: [ruleEvaluationSchema],
  stageDecision: String,
  externalServiceCalled: { type: Boolean, default: false },
  externalServiceResult: mongoose.Schema.Types.Mixed
}, { _id: false });

const auditLogSchema = new mongoose.Schema({
  requestId: {
    type: String,
    required: true,
    index: true
  },
  idempotencyKey: String,
  input: mongoose.Schema.Types.Mixed,
  stageResults: [stageResultSchema],
  finalDecision: String,
  decisionReason: String,
  totalDurationMs: Number,
  retryAttempts: { type: Number, default: 0 },
  errors: [{ type: mongoose.Schema.Types.Mixed }],
  createdAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null }
}, {
  timestamps: false
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
