# Configurable Workflow Decision Platform

A production-grade, config-driven backend that accepts structured requests, runs them through a multi-stage rules engine, manages state lifecycle, and produces fully auditable decisions — with zero hardcoded business logic.

---

## Quick Start

### Option A — Docker (recommended)
```bash
docker-compose up --build
# API available at http://localhost:3000/api
```

### Option B — Local
```bash
# Prerequisites: Node.js 18+, MongoDB running locally

npm install
cp .env.example .env        # edit as needed
npm start                   # production
npm run dev                 # with hot-reload (nodemon)
```

### Run Tests
```bash
npm test                    # all tests (uses in-memory MongoDB)
npm run test:verbose        # with test names
```

---

## Architecture

```
┌──────────────┐     POST /process      ┌───────────────────┐
│   Client     │ ─────────────────────▶ │  Express Router   │
└──────────────┘                        └────────┬──────────┘
                                                 │
                                    ┌────────────▼────────────┐
                                    │  Joi Validation         │
                                    │  Middleware             │
                                    └────────────┬────────────┘
                                                 │
                                    ┌────────────▼────────────┐
                                    │  WorkflowController     │
                                    └────────────┬────────────┘
                                                 │
                                    ┌────────────▼────────────┐
                                    │  WorkflowService        │
                                    │  • Idempotency check    │
                                    │  • State management     │
                                    │  • Audit log creation   │
                                    └────────────┬────────────┘
                                                 │
                          ┌──────────────────────▼──────────────────────┐
                          │            WorkflowEngine                    │
                          │  ┌─────────┐  ┌──────────┐  ┌───────────┐  │
                          │  │Stage 1  │  │Stage 2   │  │Stage N    │  │
                          │  │Validate │─▶│Credit    │─▶│Risk Score │  │
                          │  └────┬────┘  └────┬─────┘  └─────┬─────┘  │
                          │       │            │               │        │
                          │       └────────────▼───────────────┘        │
                          │                RulesEngine                   │
                          │       (operators: ==, <, >, between, in...)  │
                          └──────────────────────┬──────────────────────┘
                                                 │
                          ┌──────────────────────▼──────────────────────┐
                          │               MongoDB                        │
                          │  ┌──────────┐ ┌──────────┐ ┌─────────────┐ │
                          │  │Requests  │ │AuditLogs │ │WorkflowState│ │
                          │  └──────────┘ └──────────┘ └─────────────┘ │
                          └─────────────────────────────────────────────┘
```

### Component Roles

| Component | Responsibility |
|-----------|---------------|
| `routes/` | URL routing only — no logic |
| `controllers/` | HTTP layer: parse request, call service, format response |
| `services/workflowService.js` | Orchestration: idempotency, DB ops, error recovery |
| `engines/workflowEngine.js` | Stage-by-stage execution loop; calls external services |
| `engines/rulesEngine.js` | Pure rule evaluation — loads rules from config, zero hardcoding |
| `models/` | MongoDB schema definitions |
| `middleware/validate.js` | Joi schema validation |
| `middleware/errorHandler.js` | Centralized error → HTTP response mapping |
| `utils/retry.js` | Exponential backoff retry with configurable error types |
| `utils/configLoader.js` | Config hot-reload without restart |
| `mock/creditScoreService.js` | Simulated external API with random failure |
| `config/workflow.json` | **The entire workflow brain** — all rules and stages live here |

---

## API Reference

### POST /api/process
Process a new loan application through the workflow.

**Request Body:**
```json
{
  "idempotencyKey": "unique-request-id-001",
  "applicantName": "Alice Johnson",
  "age": 35,
  "annual_income": 80000,
  "employment_status": "employed",
  "loan_amount": 20000,
  "loan_purpose": "home",
  "existing_debt": 5000,
  "credit_score": 720
}
```

**Decisions returned:** `APPROVED` | `REJECTED` | `MANUAL_REVIEW` | `FAILED`

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "APPROVED",
    "decision": "APPROVED",
    "decisionReason": "All checks passed — application approved",
    "idempotencyKey": "unique-request-id-001",
    "processedAt": "2024-01-15T10:30:00.000Z",
    "summary": { "totalDurationMs": 342, "stagesCompleted": 4 }
  }
}
```

**Duplicate (409):**
```json
{
  "success": false,
  "error": {
    "code": "DUPLICATE_REQUEST",
    "message": "Duplicate request detected for idempotency key: unique-request-id-001",
    "idempotencyKey": "unique-request-id-001"
  }
}
```

---

### GET /api/status/:id
Returns current state and full state transition history.

```json
{
  "success": true,
  "data": {
    "requestId": "550e8400-...",
    "status": "APPROVED",
    "decision": "APPROVED",
    "stateHistory": [
      { "fromState": null,         "toState": "PENDING",    "timestamp": "..." },
      { "fromState": "PENDING",    "toState": "PROCESSING", "stage": "validation" },
      { "fromState": "PROCESSING", "toState": "APPROVED",   "stage": "final_decision" }
    ],
    "createdAt": "...",
    "completedAt": "..."
  }
}
```

---

### GET /api/audit/:id
Returns full explainability trail — every rule evaluated, pass/fail, and why.

```json
{
  "success": true,
  "data": {
    "requestId": "...",
    "finalDecision": "APPROVED",
    "totalDurationMs": 342,
    "stageResults": [
      {
        "stageName": "validation",
        "stageDecision": "proceed",
        "durationMs": 5,
        "rules": [
          {
            "ruleId": "age_check",
            "field": "age",
            "operator": ">=",
            "expectedValue": 18,
            "actualValue": 35,
            "result": "PASSED",
            "action": "reject",
            "message": "Applicant must be at least 18 years old"
          }
        ]
      }
    ],
    "stateHistory": [ ... ],
    "errors": []
  }
}
```

---

### POST /api/config/reload
Hot-reloads `config/workflow.json` — no server restart required.

---

### GET /api/health
Health check.

---

## Config-Driven Rules

Edit `config/workflow.json` to change any business logic. No code changes needed.

```json
{
  "stages": {
    "credit_check": {
      "rules": [
        {
          "id": "credit_score_minimum",
          "field": "credit_score",
          "operator": "<",
          "value": 500,
          "action": "reject",
          "message": "Credit score too low",
          "severity": "critical"
        }
      ]
    }
  }
}
```

**Supported operators:** `==`, `!=`, `>`, `>=`, `<`, `<=`, `between`, `in`, `not_in`, `exists`, `not_exists`

**Actions:** `reject` | `approve` | `manual_review` | `proceed`

**Severities:** `critical` | `warning` | `info`

---

## Decision Explanation Example

Input: age=35, income=80000, credit_score=720, debt=5000, loan=20000

| Stage | Rule | Actual | Expected | Result |
|-------|------|--------|----------|--------|
| validation | age_check (age >= 18) | 35 | 18 | ✅ PASS |
| validation | income_positive | 80000 | >0 | ✅ PASS |
| validation | loan_amount_max | 20000 | <=1000000 | ✅ PASS |
| credit_check | credit_score_minimum | 720 | >=500 | ✅ PASS |
| credit_check | credit_score_good | 720 | >=600 | ✅ PASS |
| risk_assessment | dti_ratio_check | 0.0625 | <=0.5 | ✅ PASS |
| risk_assessment | loan_to_income | 0.25 | <=5 | ✅ PASS |
| **Final Decision** | | | | **APPROVED** |

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP port |
| `MONGODB_URI` | `mongodb://localhost:27017/workflow_platform` | MongoDB connection |
| `LOG_LEVEL` | `info` | Winston log level |
| `MOCK_FAILURE_RATE` | `0.3` | 0–1 probability of mock API failure |
| `NODE_ENV` | `development` | Environment |

---

## Trade-offs & Design Decisions

- **Config-driven engine** — all rules in JSON; swap files for different domains (loans, insurance, etc.)
- **Idempotency keys** — client-supplied UUIDs prevent duplicate processing on retries
- **Exponential backoff** — retry delay doubles each attempt (1s → 2s → 4s)
- **Audit-first** — logs are written before, during, and after each stage; survives partial failures
- **MongoDB** — flexible schema supports evolving rule result shapes without migrations
- **Hot-reload** — `POST /api/config/reload` applies config changes instantly in production
- **In-memory DB for tests** — no MongoDB needed to run the test suite

---

## Project Structure

```
workflow-platform/
├── app.js                     # Express app (no HTTP server — for testability)
├── server.js                  # Entry point: DB connect + listen
├── config/
│   └── workflow.json          # ← THE ENTIRE BRAIN (rules + stages + retry config)
├── controllers/
│   └── workflowController.js  # HTTP request/response layer
├── engines/
│   ├── rulesEngine.js         # Pure rule evaluation (no DB, no side-effects)
│   └── workflowEngine.js      # Stage orchestration + external service calls
├── middleware/
│   ├── errorHandler.js        # Global error → HTTP response mapping
│   └── validate.js            # Joi schema validation
├── mock/
│   └── creditScoreService.js  # Simulated credit bureau with random failures
├── models/
│   ├── Request.js             # Request lifecycle document
│   ├── AuditLog.js            # Full audit trail per request
│   └── WorkflowState.js       # State transition history
├── routes/
│   └── index.js               # Route definitions
├── services/
│   └── workflowService.js     # Business logic orchestration
├── tests/
│   ├── setup.js               # In-memory MongoDB helpers
│   └── workflow.test.js       # Full integration + unit test suite
├── utils/
│   ├── configLoader.js        # JSON config loading + hot-reload
│   ├── errors.js              # Typed error classes
│   ├── logger.js              # Winston logger
│   └── retry.js               # Exponential backoff utility
├── Dockerfile
├── docker-compose.yml
├── SAMPLE_REQUESTS.sh
└── README.md
```
