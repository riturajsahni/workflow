const mongoose = require('mongoose');

const requestSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // UUID
  idempotencyKey: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  input: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  status: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'APPROVED', 'REJECTED', 'MANUAL_REVIEW', 'RETRY', 'FAILED'],
    default: 'PENDING',
    index: true
  },
  currentStage: {
    type: String,
    default: null
  },
  retryCount: {
    type: Number,
    default: 0
  },
  decision: {
    type: String,
    default: null
  },
  decisionReason: {
    type: String,
    default: null
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null }
}, {
  timestamps: false,
  _id: false
});

requestSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

requestSchema.pre('findOneAndUpdate', function (next) {
  this.set({ updatedAt: new Date() });
  next();
});

module.exports = mongoose.model('Request', requestSchema);
