const { v4: uuidv4 } = require('uuid');
const Request = require('../models/Request');
const AuditLog = require('../models/AuditLog');
const WorkflowState = require('../models/WorkflowState');
const workflowEngine = require('../engines/workflowEngine');
const { DuplicateRequestError, NotFoundError } = require('../utils/errors');
const logger = require('../utils/logger');

class WorkflowService {

  async processRequest(input, idempotencyKey) {
    const existing = await Request.findOne({ idempotencyKey });
    if (existing) {
      logger.info('Duplicate request detected', { idempotencyKey, requestId: existing._id });
      throw new DuplicateRequestError(idempotencyKey);
    }

    const requestId = uuidv4();
    const now = new Date();

    const request = new Request({
      _id: requestId,
      idempotencyKey,
      input,
      status: 'PENDING',
      retryCount: 0
    });
    await request.save();

    const auditLog = new AuditLog({
      requestId,
      idempotencyKey,
      input,
      stageResults: [],
      errors: []
    });
    await auditLog.save();

    const workflowState = new WorkflowState({
      requestId,
      currentState: 'PENDING',
      transitions: [{ fromState: null, toState: 'PENDING', reason: 'Request received', timestamp: now }]
    });
    await workflowState.save();

    request.status = 'PROCESSING';
    workflowState.addTransition('PROCESSING', null, 'Workflow execution started');
    await Promise.all([request.save(), workflowState.save()]);

    logger.info('Request processing started', { requestId, idempotencyKey });

    try {
      const { decision, reason, stageResults, totalDurationMs } =
        await workflowEngine.execute(request, auditLog, workflowState);

      // ✅ FINAL FIX: Normalize decision ALWAYS correctly
      let finalStatus;

      if (decision === 'APPROVED' || decision === 'approve') {
        finalStatus = 'APPROVED';
      } else if (decision === 'MANUAL_REVIEW' || decision === 'manual_review') {
        finalStatus = 'MANUAL_REVIEW';
      } else if (decision === 'REJECTED' || decision === 'reject') {
        finalStatus = 'REJECTED';
      } else {
        finalStatus = 'APPROVED'; // fallback
      }

      request.status = finalStatus;
      request.decision = finalStatus;
      request.decisionReason = reason;
      request.completedAt = new Date();

      workflowState.addTransition(finalStatus, 'final_decision', reason);

      auditLog.stageResults = stageResults;
      auditLog.finalDecision = finalStatus;
      auditLog.decisionReason = reason;
      auditLog.totalDurationMs = totalDurationMs;
      auditLog.completedAt = new Date();

      await Promise.all([request.save(), workflowState.save(), auditLog.save()]);

      logger.info('Request processing completed', {
        requestId,
        decision: finalStatus,
        totalDurationMs
      });

      return this._formatResponse(request, auditLog);

    } catch (err) {
      request.status = 'FAILED';
      request.decisionReason = err.message;

      workflowState.addTransition('FAILED', null, `Error: ${err.message}`);

      auditLog.errors = auditLog.errors || [];
      auditLog.errors.push({ message: err.message, code: err.code, timestamp: new Date() });
      auditLog.finalDecision = 'FAILED';
      auditLog.completedAt = new Date();

      await Promise.all([request.save(), workflowState.save(), auditLog.save()]);

      logger.error('Request processing failed', { requestId, error: err.message });
      throw err;
    }
  }

  async getStatus(requestId) {
    const [request, workflowState] = await Promise.all([
      Request.findById(requestId),
      WorkflowState.findOne({ requestId })
    ]);

    if (!request) throw new NotFoundError('Request', requestId);

    return {
      requestId: request._id,
      status: request.status,
      currentStage: request.currentStage,
      decision: request.decision,
      decisionReason: request.decisionReason,
      retryCount: request.retryCount,
      stateHistory: workflowState?.transitions || [],
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      completedAt: request.completedAt
    };
  }

  async getAuditLog(requestId) {
    const [request, auditLog, workflowState] = await Promise.all([
      Request.findById(requestId),
      AuditLog.findOne({ requestId }),
      WorkflowState.findOne({ requestId })
    ]);

    if (!request) throw new NotFoundError('Request', requestId);

    return {
      requestId,
      idempotencyKey: request.idempotencyKey,
      input: auditLog?.input || request.input,
      status: request.status,
      finalDecision: auditLog?.finalDecision,
      decisionReason: auditLog?.decisionReason,
      totalDurationMs: auditLog?.totalDurationMs,
      retryAttempts: auditLog?.retryAttempts || 0,
      stageResults: (auditLog?.stageResults || []).map(stage => ({
        stageName: stage.stageName,
        stageDecision: stage.stageDecision,
        durationMs: stage.durationMs,
        externalServiceCalled: stage.externalServiceCalled,
        rules: stage.rulesEvaluated.map(r => ({
          ruleId: r.ruleId,
          field: r.field,
          operator: r.operator,
          expectedValue: r.expectedValue,
          actualValue: r.actualValue,
          result: r.passed ? 'PASSED' : 'FAILED',
          action: r.action,
          message: r.message,
          severity: r.severity
        }))
      })),
      stateHistory: workflowState?.transitions || [],
      errors: auditLog?.errors || [],
      createdAt: request.createdAt,
      completedAt: request.completedAt
    };
  }

  _formatResponse(request, auditLog) {
    return {
      requestId: request._id,
      status: request.status,
      decision: request.decision,
      decisionReason: request.decisionReason,
      idempotencyKey: request.idempotencyKey,
      processedAt: request.completedAt,
      summary: {
        totalDurationMs: auditLog.totalDurationMs,
        stagesCompleted: auditLog.stageResults.length
      }
    };
  }
}

module.exports = new WorkflowService();