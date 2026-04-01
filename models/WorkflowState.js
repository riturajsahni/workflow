const mongoose = require('mongoose');

const stateTransitionSchema = new mongoose.Schema({
  fromState: String,
  toState: {
    type: String,
    required: true
  },
  stage: String,
  reason: String,
  timestamp: { type: Date, default: Date.now },
  metadata: mongoose.Schema.Types.Mixed
}, { _id: false });

const workflowStateSchema = new mongoose.Schema({
  requestId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  currentState: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'APPROVED', 'REJECTED', 'MANUAL_REVIEW', 'RETRY', 'FAILED'],
    default: 'PENDING'
  },
  transitions: [stateTransitionSchema],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: false });

workflowStateSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

/**
 * Add a state transition to the history.
 */
workflowStateSchema.methods.addTransition = function (toState, stage, reason, metadata = {}) {
  const fromState = this.currentState;
  this.transitions.push({ fromState, toState, stage, reason, metadata });
  this.currentState = toState;
  this.updatedAt = new Date();
};

module.exports = mongoose.model('WorkflowState', workflowStateSchema);
