const express = require('express');
const router = express.Router();
const controller = require('../controllers/workflowController');
const { validateProcessRequest } = require('../middleware/validate');

// Core workflow APIs
router.post('/process', validateProcessRequest, controller.processRequest);
router.get('/status/:id', controller.getStatus);
router.get('/audit/:id', controller.getAuditLog);

// Admin / config APIs
router.post('/config/reload', controller.reloadWorkflowConfig);

// Health check
router.get('/health', controller.healthCheck);

module.exports = router;
