const workflowService = require('../services/workflowService');
const { reloadConfig } = require('../utils/configLoader');
const logger = require('../utils/logger');

/**
 * POST /process
 * Accept and process a new workflow request.
 */
async function processRequest(req, res, next) {
  try {
    const { idempotencyKey, ...input } = req.body;

    logger.info('Processing new request', {
      idempotencyKey,
      applicant: input.applicantName
    });

    const result = await workflowService.processRequest(input, idempotencyKey);

    const statusCode = result.decision === 'APPROVED' ? 200
      : result.decision === 'REJECTED' ? 200  // Still 200 — not an HTTP error
      : result.decision === 'MANUAL_REVIEW' ? 200
      : 200;

    res.status(statusCode).json({
      success: true,
      data: result
    });

  } catch (err) {
    next(err);
  }
}

/**
 * GET /status/:id
 * Return current status and state history of a request.
 */
async function getStatus(req, res, next) {
  try {
    const { id } = req.params;
    const status = await workflowService.getStatus(id);

    res.json({
      success: true,
      data: status
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /audit/:id
 * Return full audit trail with rule evaluations.
 */
async function getAuditLog(req, res, next) {
  try {
    const { id } = req.params;
    const audit = await workflowService.getAuditLog(id);

    res.json({
      success: true,
      data: audit
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /config/reload
 * Hot-reload workflow config without restarting the server.
 */
async function reloadWorkflowConfig(req, res, next) {
  try {
    const config = reloadConfig();
    logger.info('Workflow config reloaded via API');
    res.json({
      success: true,
      message: 'Workflow configuration reloaded',
      workflow: config.workflow
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /health
 * Health check endpoint.
 */
async function healthCheck(req, res) {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
}

module.exports = {
  processRequest,
  getStatus,
  getAuditLog,
  reloadWorkflowConfig,
  healthCheck
};
