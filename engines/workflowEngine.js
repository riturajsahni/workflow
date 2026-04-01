const rulesEngine = require('./rulesEngine');
const creditScoreService = require('../mock/creditScoreService');
const { getConfig, getWorkflowStages, getStageRules, getRetryConfig } = require('../utils/configLoader');
const { withRetry } = require('../utils/retry');
const { ExternalServiceError } = require('../utils/errors');
const logger = require('../utils/logger');

class WorkflowEngine {

  async execute(request, auditLog, workflowState) {
    const startTime = Date.now();
    const stages = getWorkflowStages();
    const retryConfig = getRetryConfig();
    const stageResults = [];

    let enrichedData = { ...request.input };
    let globalCriticalFailures = 0;
    let finalDecision = 'proceed';
    let decisionReason = '';

    for (const stageName of stages) {
      const stageConfig = getConfig().stages?.[stageName];
      if (!stageConfig) continue;

      const stageResult = {
        stageName,
        rulesEvaluated: [],
        stageDecision: 'proceed'
      };

      try {
        // external API
        if (stageConfig.externalService) {
          const { result } = await withRetry(
            () => this._callExternalService(stageConfig.externalService, request._id, enrichedData),
            retryConfig
          );

          enrichedData.credit_score = result.score || result.creditScore;
        }

        enrichedData = this._computeDerivedFields(enrichedData);
        enrichedData.__critical_failures__ = globalCriticalFailures;

        const rules = getStageRules(stageName);

        const { results, criticalFailures, hasManualReview, decision } =
          rulesEngine.evaluate(rules, enrichedData);

        stageResult.rulesEvaluated = results;
        stageResult.stageDecision = decision;

        globalCriticalFailures += criticalFailures;

        if (decision === 'reject') {
          finalDecision = 'reject';
          decisionReason = results.find(r => !r.passed)?.message;
        }

        if (decision === 'manual_review' && finalDecision !== 'reject') {
          finalDecision = 'manual_review';
          decisionReason = results.find(r => !r.passed)?.message;
        }

      } catch (err) {
        if (err instanceof ExternalServiceError) {
          finalDecision = 'reject';
          decisionReason = err.message;
        } else {
          throw err;
        }
      }

      stageResults.push(stageResult);

      if (finalDecision === 'reject') break;
    }

    // ✅ FINAL FIX (MOST IMPORTANT)
    if (finalDecision === 'reject') {
      finalDecision = 'reject';
    } else if (finalDecision === 'manual_review') {
      finalDecision = 'manual_review';
    } else {
      finalDecision = 'approve';
    }

    const config = getConfig();
    const decisionMatrix = config.decisionMatrix || {};

    const mappedDecision =
      decisionMatrix[finalDecision] || finalDecision.toUpperCase();

    if (!decisionReason && mappedDecision === 'APPROVED') {
      decisionReason = 'All checks passed';
    }

    return {
      decision: mappedDecision,
      reason: decisionReason,
      stageResults,
      totalDurationMs: Date.now() - startTime
    };
  }

  async _callExternalService(serviceName, requestId, data) {
    if (serviceName === 'credit_score_api') {
      return creditScoreService.getCreditScore(requestId, data);
    }
    throw new Error(`Unknown service: ${serviceName}`);
  }

  _computeDerivedFields(data) {
    const enriched = { ...data };

    if (enriched.annual_income > 0 && enriched.existing_debt !== undefined) {
      enriched.debt_to_income_ratio =
        enriched.existing_debt / enriched.annual_income;
    }

    if (enriched.annual_income > 0 && enriched.loan_amount !== undefined) {
      enriched.loan_to_income_ratio =
        enriched.loan_amount / enriched.annual_income;
    }

    return enriched;
  }
}

module.exports = new WorkflowEngine();