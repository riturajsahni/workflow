const logger = require('./logger');

/**
 * Executes a function with exponential backoff retry logic.
 * @param {Function} fn - Async function to execute
 * @param {Object} options - Retry configuration
 * @param {number} options.maxRetries - Maximum number of retry attempts
 * @param {number} options.delayMs - Base delay in milliseconds
 * @param {string[]} options.retryableErrors - Error codes that are retryable
 * @param {string} options.context - Context label for logging
 * @returns {Promise<{result, attempts}>}
 */
async function withRetry(fn, options = {}) {
  const {
    maxRetries = 3,
    delayMs = 1000,
    retryableErrors = ['EXTERNAL_API_FAILURE', 'TIMEOUT'],
    context = 'operation'
  } = options;

  let attempts = 0;
  let lastError;

  while (attempts <= maxRetries) {
    try {
      const result = await fn();
      if (attempts > 0) {
        logger.info(`${context} succeeded after ${attempts} retries`);
      }
      return { result, attempts };
    } catch (err) {
      lastError = err;
      attempts++;

      const isRetryable = err.retryable || retryableErrors.includes(err.code);

      if (!isRetryable || attempts > maxRetries) {
        logger.error(`${context} failed permanently after ${attempts} attempt(s)`, {
          error: err.message,
          code: err.code
        });
        throw err;
      }

      const backoffMs = delayMs * Math.pow(2, attempts - 1);
      logger.warn(`${context} failed — retrying in ${backoffMs}ms (attempt ${attempts}/${maxRetries})`, {
        error: err.message,
        code: err.code
      });

      await sleep(backoffMs);
    }
  }

  throw lastError;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { withRetry, sleep };
