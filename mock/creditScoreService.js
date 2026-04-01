const { ExternalServiceError } = require('../utils/errors');
const logger = require('../utils/logger');

const FAILURE_RATE = parseFloat(process.env.MOCK_FAILURE_RATE || '0.3'); // 30% failure rate

/**
 * Mock Credit Score API service.
 * Simulates an external credit bureau API with random failures.
 */
class CreditScoreService {
  /**
   * Fetch credit score for an applicant.
   * Randomly fails to simulate real-world external API behavior.
   */
  async getCreditScore(applicantId, inputData) {
    logger.info('Calling mock credit score API', { applicantId });

    // Simulate network delay
    await sleep(100 + Math.random() * 200);

    // Simulate random failure
    if (Math.random() < FAILURE_RATE) {
      logger.warn('Mock credit score API randomly failed', { applicantId });
      const error = new ExternalServiceError(
        'credit_score_api',
        'Connection timeout — service unavailable'
      );
      error.retryable = true;
      throw error;
    }

    // If credit_score is provided in input, use it (test override)
    // Otherwise generate a plausible score based on income and other factors
    let score = inputData.credit_score;

    if (score === undefined || score === null) {
      // Deterministic simulation based on applicant data
      const base = 500;
      const incomeBonus = Math.min((inputData.annual_income || 0) / 1000, 150);
      const noise = Math.floor(Math.random() * 100);
      score = Math.floor(base + incomeBonus + noise);
      score = Math.min(850, Math.max(300, score));
    }

    logger.info('Credit score API returned', { applicantId, score });

    return {
      applicantId,
      creditScore: score,
      reportId: `RPT-${Date.now()}`,
      fetchedAt: new Date().toISOString(),
      source: 'mock_credit_bureau'
    };
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = new CreditScoreService();
