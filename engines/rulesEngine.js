const logger = require('../utils/logger');

class RulesEngine {
  evaluate(rules, data) {
    const results = [];
    let criticalFailures = 0;
    let hasManualReview = false;
    let hasReject = false;

    for (const rule of rules) {
      const actualValue = this._getFieldValue(data, rule.field);
      const passed = this._applyOperator(actualValue, rule.operator, rule.value);

      results.push({
        ruleId: rule.id,
        field: rule.field,
        expectedValue: rule.value,
        actualValue,
        passed,
        action: rule.action,
        message: rule.message,
        severity: rule.severity
      });

      // ✅ IMPORTANT: action fires when condition FAILS
      if (!passed) {
        if (rule.action === 'reject') {
          hasReject = true;
          if (rule.severity === 'critical') {
            criticalFailures++;
          }
        }

        if (rule.action === 'manual_review' && !hasReject) {
          hasManualReview = true;
        }
      }
    }

    let decision;
    if (hasReject) decision = 'reject';
    else if (hasManualReview) decision = 'manual_review';
    else decision = 'proceed';

    return { results, criticalFailures, hasManualReview, decision };
  }

  _getFieldValue(data, field) {
    return field.split('.').reduce((obj, key) => obj?.[key], data);
  }

  _applyOperator(actual, operator, expected) {
    switch (operator) {
      case '>=': return Number(actual) >= Number(expected);
      case '<=': return Number(actual) <= Number(expected);
      case '<': return Number(actual) < Number(expected);
      case '>': return Number(actual) > Number(expected);
      case 'between': return actual >= expected[0] && actual <= expected[1];
      case 'in': return expected.includes(actual);
      default:
        logger.warn(`Unknown operator: ${operator}`);
        return false;
    }
  }
}

module.exports = new RulesEngine();