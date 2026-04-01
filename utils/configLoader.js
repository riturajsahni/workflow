const fs = require('fs');
const path = require('path');
const logger = require('./logger');

let cachedConfig = null;
let configPath = null;

/**
 * Loads and caches workflow configuration from a JSON file.
 * Can be hot-reloaded by calling loadConfig() again.
 */
function loadConfig(filePath) {
  const resolvedPath = filePath || path.join(__dirname, '../config/workflow.json');
  configPath = resolvedPath;

  try {
    const raw = fs.readFileSync(resolvedPath, 'utf8');
    cachedConfig = JSON.parse(raw);
    logger.info(`Workflow config loaded from: ${resolvedPath}`, {
      workflowName: cachedConfig.workflow?.name,
      version: cachedConfig.workflow?.version
    });
    return cachedConfig;
  } catch (err) {
    logger.error('Failed to load workflow config', { error: err.message, path: resolvedPath });
    throw new Error(`Config load failed: ${err.message}`);
  }
}

function getConfig() {
  if (!cachedConfig) {
    return loadConfig();
  }
  return cachedConfig;
}

function reloadConfig() {
  cachedConfig = null;
  return loadConfig(configPath);
}

function getStageRules(stageName) {
  const config = getConfig();
  return config.stages?.[stageName]?.rules || [];
}

function getWorkflowStages() {
  const config = getConfig();
  return config.workflow?.stages || [];
}

function getRetryConfig() {
  const config = getConfig();
  return config.workflow?.retryConfig || { maxRetries: 3, retryDelayMs: 1000 };
}

module.exports = {
  loadConfig,
  getConfig,
  reloadConfig,
  getStageRules,
  getWorkflowStages,
  getRetryConfig
};
