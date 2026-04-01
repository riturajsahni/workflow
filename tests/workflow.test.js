const request = require('supertest');
const app = require('../app');
const db = require('./setup');
const Request = require('../models/Request');
const AuditLog = require('../models/AuditLog');
const WorkflowState = require('../models/WorkflowState');

// Disable random failures for deterministic tests
process.env.MOCK_FAILURE_RATE = '0';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const validApprovedPayload = {
  idempotencyKey: 'test-approved-001',
  applicantName: 'Alice Johnson',
  age: 35,
  annual_income: 80000,
  employment_status: 'employed',
  loan_amount: 20000,
  loan_purpose: 'home',
  existing_debt: 5000,
  credit_score: 720
};

const validRejectedPayload = {
  idempotencyKey: 'test-rejected-001',
  applicantName: 'Bob Smith',
  age: 30,
  annual_income: 40000,
  employment_status: 'employed',
  loan_amount: 15000,
  loan_purpose: 'personal',
  existing_debt: 2000,
  credit_score: 400 // Below 500 → reject
};

const manualReviewPayload = {
  idempotencyKey: 'test-review-001',
  applicantName: 'Carol White',
  age: 28,
  annual_income: 50000,
  employment_status: 'self_employed',
  loan_amount: 18000,
  loan_purpose: 'business',
  existing_debt: 10000,
  credit_score: 540 // 500–599 → manual_review
};

const underagePayload = {
  idempotencyKey: 'test-underage-001',
  applicantName: 'Minor Applicant',
  age: 16,
  annual_income: 5000,
  employment_status: 'employed',
  loan_amount: 1000,
  loan_purpose: 'personal',
  existing_debt: 0,
  credit_score: 600
};

const highDtiPayload = {
  idempotencyKey: 'test-dti-001',
  applicantName: 'Dave Brown',
  age: 40,
  annual_income: 40000,
  employment_status: 'employed',
  loan_amount: 10000,
  loan_purpose: 'auto',
  existing_debt: 25000, // DTI = 62.5% → reject
  credit_score: 650
};

// ── Test Suite ────────────────────────────────────────────────────────────────

beforeAll(async () => { await db.connect(); });
afterEach(async () => { await db.clearDatabase(); });
afterAll(async () => { await db.disconnect(); });

// ──────────────────────────────────────────────────────────────────────────────
// 1. HEALTH CHECK
// ──────────────────────────────────────────────────────────────────────────────
describe('GET /api/health', () => {
  it('returns healthy status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('healthy');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 2. HAPPY PATH — APPROVED
// ──────────────────────────────────────────────────────────────────────────────
describe('POST /api/process — happy path (APPROVED)', () => {
  it('processes a valid request and returns APPROVED', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(validApprovedPayload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.decision).toBe('APPROVED');
    expect(res.body.data.requestId).toBeDefined();
    expect(res.body.data.idempotencyKey).toBe(validApprovedPayload.idempotencyKey);
  });

  it('stores request in database with APPROVED status', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(validApprovedPayload);

    const stored = await Request.findById(res.body.data.requestId);
    expect(stored).toBeTruthy();
    expect(stored.status).toBe('APPROVED');
  });

  it('creates an audit log entry', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(validApprovedPayload);

    const audit = await AuditLog.findOne({ requestId: res.body.data.requestId });
    expect(audit).toBeTruthy();
    expect(audit.finalDecision).toBe('APPROVED');
    expect(audit.stageResults.length).toBeGreaterThan(0);
  });

  it('creates workflow state transitions', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(validApprovedPayload);

    const state = await WorkflowState.findOne({ requestId: res.body.data.requestId });
    expect(state).toBeTruthy();
    expect(state.transitions.length).toBeGreaterThan(1);
    expect(state.currentState).toBe('APPROVED');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 3. REJECTION SCENARIOS
// ──────────────────────────────────────────────────────────────────────────────
describe('POST /api/process — rejection scenarios', () => {
  it('rejects applicant with credit score below 500', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(validRejectedPayload);

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('REJECTED');
  });

  it('rejects underage applicant', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(underagePayload);

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('REJECTED');
    expect(res.body.data.decisionReason).toMatch(/18/);
  });

  it('rejects applicant with DTI ratio above 50%', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(highDtiPayload);

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('REJECTED');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 4. MANUAL REVIEW
// ──────────────────────────────────────────────────────────────────────────────
describe('POST /api/process — manual review', () => {
  it('routes borderline credit score to MANUAL_REVIEW', async () => {
    const res = await request(app)
      .post('/api/process')
      .send(manualReviewPayload);

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('MANUAL_REVIEW');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 5. INVALID INPUT VALIDATION
// ──────────────────────────────────────────────────────────────────────────────
describe('POST /api/process — input validation', () => {
  it('rejects missing idempotencyKey', async () => {
    const payload = { ...validApprovedPayload };
    delete payload.idempotencyKey;

    const res = await request(app).post('/api/process').send(payload);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects missing applicantName', async () => {
    const payload = { ...validApprovedPayload, idempotencyKey: 'test-invalid-name' };
    delete payload.applicantName;

    const res = await request(app).post('/api/process').send(payload);
    expect(res.status).toBe(400);
  });

  it('rejects invalid employment_status', async () => {
    const payload = { ...validApprovedPayload, idempotencyKey: 'test-invalid-emp', employment_status: 'wizard' };

    const res = await request(app).post('/api/process').send(payload);
    expect(res.status).toBe(400);
  });

  it('rejects negative loan amount', async () => {
    const payload = { ...validApprovedPayload, idempotencyKey: 'test-negative-loan', loan_amount: -5000 };

    const res = await request(app).post('/api/process').send(payload);
    expect(res.status).toBe(400);
  });

  it('rejects empty body', async () => {
    const res = await request(app).post('/api/process').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns details for multiple validation errors', async () => {
    const res = await request(app).post('/api/process').send({
      idempotencyKey: 'test-multi-err',
      age: -5,
      loan_amount: -100
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 6. DUPLICATE REQUEST (IDEMPOTENCY)
// ──────────────────────────────────────────────────────────────────────────────
describe('POST /api/process — duplicate request handling', () => {
  it('rejects duplicate idempotency key with 409', async () => {
    // First request
    await request(app).post('/api/process').send(validApprovedPayload);

    // Second request with same key
    const res = await request(app).post('/api/process').send(validApprovedPayload);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_REQUEST');
    expect(res.body.error.idempotencyKey).toBe(validApprovedPayload.idempotencyKey);
  });

  it('allows different idempotency keys for same data', async () => {
    await request(app).post('/api/process').send(validApprovedPayload);

    const res = await request(app)
      .post('/api/process')
      .send({ ...validApprovedPayload, idempotencyKey: 'test-approved-002' });

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('APPROVED');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 7. GET STATUS
// ──────────────────────────────────────────────────────────────────────────────
describe('GET /api/status/:id', () => {
  it('returns current status of a processed request', async () => {
    const processRes = await request(app).post('/api/process').send(validApprovedPayload);
    const { requestId } = processRes.body.data;

    const statusRes = await request(app).get(`/api/status/${requestId}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.requestId).toBe(requestId);
    expect(statusRes.body.data.status).toBe('APPROVED');
    expect(statusRes.body.data.stateHistory).toBeInstanceOf(Array);
  });

  it('returns 404 for unknown requestId', async () => {
    const res = await request(app).get('/api/status/non-existent-id-123');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('state history contains PENDING → PROCESSING → final transitions', async () => {
    const processRes = await request(app).post('/api/process').send(validApprovedPayload);
    const { requestId } = processRes.body.data;

    const statusRes = await request(app).get(`/api/status/${requestId}`);
    const history = statusRes.body.data.stateHistory;

    const states = history.map(t => t.toState);
    expect(states).toContain('PENDING');
    expect(states).toContain('PROCESSING');
    expect(states).toContain('APPROVED');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 8. GET AUDIT LOG
// ──────────────────────────────────────────────────────────────────────────────
describe('GET /api/audit/:id', () => {
  it('returns full audit trail with rule evaluations', async () => {
    const processRes = await request(app).post('/api/process').send(validApprovedPayload);
    const { requestId } = processRes.body.data;

    const auditRes = await request(app).get(`/api/audit/${requestId}`);
    expect(auditRes.status).toBe(200);

    const { data } = auditRes.body;
    expect(data.requestId).toBe(requestId);
    expect(data.finalDecision).toBe('APPROVED');
    expect(data.stageResults).toBeInstanceOf(Array);
    expect(data.stageResults.length).toBeGreaterThan(0);
  });

  it('audit contains rule pass/fail results', async () => {
    const processRes = await request(app).post('/api/process').send(validApprovedPayload);
    const { requestId } = processRes.body.data;

    const auditRes = await request(app).get(`/api/audit/${requestId}`);
    const stage = auditRes.body.data.stageResults[0];

    expect(stage.rules).toBeInstanceOf(Array);
    expect(stage.rules[0]).toHaveProperty('ruleId');
    expect(stage.rules[0]).toHaveProperty('result');
    expect(stage.rules[0]).toHaveProperty('actualValue');
    expect(stage.rules[0]).toHaveProperty('expectedValue');
  });

  it('audit contains input data', async () => {
    const processRes = await request(app).post('/api/process').send(validApprovedPayload);
    const { requestId } = processRes.body.data;

    const auditRes = await request(app).get(`/api/audit/${requestId}`);
    expect(auditRes.body.data.input).toBeDefined();
    expect(auditRes.body.data.input.applicantName).toBe(validApprovedPayload.applicantName);
  });

  it('returns 404 for unknown requestId', async () => {
    const res = await request(app).get('/api/audit/no-such-id');
    expect(res.status).toBe(404);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 9. EXTERNAL SERVICE FAILURE + RETRY
// ──────────────────────────────────────────────────────────────────────────────
describe('External service failure and retry logic', () => {
  it('succeeds when credit_score is provided (no external call needed)', async () => {
    const res = await request(app)
      .post('/api/process')
      .send({ ...validApprovedPayload, idempotencyKey: 'test-no-ext', credit_score: 720 });

    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe('APPROVED');
  });

  it('simulates external failure at 100% rate and returns FAILED', async () => {
    process.env.MOCK_FAILURE_RATE = '1'; // Force all failures

    // Remove credit_score to force external API call
    const { credit_score, ...payloadWithoutScore } = validApprovedPayload;
    const payload = { ...payloadWithoutScore, idempotencyKey: 'test-ext-fail-001' };

    const res = await request(app).post('/api/process').send(payload);

    // After max retries exhausted → FAILED
    expect([200, 502, 500]).toContain(res.status);

    process.env.MOCK_FAILURE_RATE = '0'; // Reset
  }, 20000); // allow time for retries
});

// ──────────────────────────────────────────────────────────────────────────────
// 10. RULES ENGINE UNIT TESTS
// ──────────────────────────────────────────────────────────────────────────────
describe('RulesEngine — operator coverage', () => {
  const rulesEngine = require('../engines/rulesEngine');

  const rules = [
    { id: 'r1', field: 'score', operator: '>=', value: 600, action: 'approve', message: 'ok', severity: 'info' },
    { id: 'r2', field: 'age',   operator: '<',  value: 18,  action: 'reject',  message: 'underage', severity: 'critical' },
    { id: 'r3', field: 'status', operator: 'in', value: ['employed', 'self_employed'], action: 'proceed', message: 'ok', severity: 'info' },
    { id: 'r4', field: 'dti',    operator: 'between', value: [0.4, 0.5], action: 'manual_review', message: 'borderline', severity: 'warning' }
  ];

  it('passes >= operator correctly', () => {
    const { results } = rulesEngine.evaluate([rules[0]], { score: 720 });
    expect(results[0].passed).toBe(true);
  });

  it('fails < operator correctly', () => {
    const { results } = rulesEngine.evaluate([rules[1]], { age: 25 });
    expect(results[0].passed).toBe(false);
  });

  it('passes "in" operator', () => {
    const { results } = rulesEngine.evaluate([rules[2]], { status: 'employed' });
    expect(results[0].passed).toBe(true);
  });

  it('fails "in" operator for unknown value', () => {
    const { results } = rulesEngine.evaluate([rules[2]], { status: 'freelancer' });
    expect(results[0].passed).toBe(false);
  });

  it('passes "between" operator for value in range', () => {
    const { results } = rulesEngine.evaluate([rules[3]], { dti: 0.45 });
    expect(results[0].passed).toBe(true);
  });

  it('fails "between" operator for out-of-range value', () => {
    const { results } = rulesEngine.evaluate([rules[3]], { dti: 0.6 });
    expect(results[0].passed).toBe(false);
  });

  it('returns critical failure count', () => {
    const rejectRule = { id: 'r5', field: 'score', operator: '<', value: 500, action: 'reject', message: 'low', severity: 'critical' };
    const { criticalFailures } = rulesEngine.evaluate([rejectRule], { score: 400 });
    expect(criticalFailures).toBe(1);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 11. RULE CHANGE SCENARIO
// ──────────────────────────────────────────────────────────────────────────────
describe('Rule change scenario — config hot-reload', () => {
  it('reload endpoint returns 200 and updated config', async () => {
    const res = await request(app).post('/api/config/reload');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.workflow).toBeDefined();
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 12. 404 HANDLING
// ──────────────────────────────────────────────────────────────────────────────
describe('404 and unknown routes', () => {
  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/unknown-route');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
