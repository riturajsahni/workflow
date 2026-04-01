# ============================================================
# Configurable Workflow Decision Platform — Sample API Requests
# Use with curl, Postman, or any HTTP client
# Base URL: http://localhost:3000/api
# ============================================================

# ── 1. HAPPY PATH — Should return APPROVED ───────────────────
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-001",
    "applicantName": "Alice Johnson",
    "age": 35,
    "annual_income": 80000,
    "employment_status": "employed",
    "loan_amount": 20000,
    "loan_purpose": "home",
    "existing_debt": 5000,
    "credit_score": 720
  }'

# Expected response:
# {
#   "success": true,
#   "data": {
#     "requestId": "uuid-here",
#     "status": "APPROVED",
#     "decision": "APPROVED",
#     "decisionReason": "All checks passed — application approved"
#   }
# }

# ── 2. LOW CREDIT SCORE — Should return REJECTED ─────────────
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-002",
    "applicantName": "Bob Smith",
    "age": 30,
    "annual_income": 40000,
    "employment_status": "employed",
    "loan_amount": 15000,
    "loan_purpose": "personal",
    "existing_debt": 2000,
    "credit_score": 400
  }'

# ── 3. BORDERLINE CREDIT — Should return MANUAL_REVIEW ───────
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-003",
    "applicantName": "Carol White",
    "age": 28,
    "annual_income": 50000,
    "employment_status": "self_employed",
    "loan_amount": 18000,
    "loan_purpose": "business",
    "existing_debt": 10000,
    "credit_score": 540
  }'

# ── 4. DUPLICATE REQUEST — Should return 409 ─────────────────
# Run request 1 again with same idempotencyKey
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-001",
    "applicantName": "Alice Johnson",
    "age": 35,
    "annual_income": 80000,
    "employment_status": "employed",
    "loan_amount": 20000,
    "loan_purpose": "home",
    "existing_debt": 5000,
    "credit_score": 720
  }'

# ── 5. INVALID INPUT — Should return 400 ─────────────────────
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-bad",
    "applicantName": "Bad Actor",
    "age": 16,
    "annual_income": -5000,
    "employment_status": "unknown_type",
    "loan_amount": 0,
    "loan_purpose": "personal"
  }'

# ── 6. GET STATUS ─────────────────────────────────────────────
# Replace {REQUEST_ID} with actual UUID from POST /process response
curl http://localhost:3000/api/status/{REQUEST_ID}

# Expected response:
# {
#   "success": true,
#   "data": {
#     "requestId": "...",
#     "status": "APPROVED",
#     "stateHistory": [
#       { "fromState": null,         "toState": "PENDING",    ... },
#       { "fromState": "PENDING",    "toState": "PROCESSING", ... },
#       { "fromState": "PROCESSING", "toState": "APPROVED",   ... }
#     ]
#   }
# }

# ── 7. GET AUDIT LOG ──────────────────────────────────────────
curl http://localhost:3000/api/audit/{REQUEST_ID}

# ── 8. HOT-RELOAD CONFIG ──────────────────────────────────────
# Modify config/workflow.json then call this — no restart needed
curl -X POST http://localhost:3000/api/config/reload

# ── 9. HEALTH CHECK ───────────────────────────────────────────
curl http://localhost:3000/api/health

# ── 10. HIGH DTI RATIO — Should return REJECTED ──────────────
curl -X POST http://localhost:3000/api/process \
  -H "Content-Type: application/json" \
  -d '{
    "idempotencyKey": "loan-req-004",
    "applicantName": "Dave Brown",
    "age": 40,
    "annual_income": 40000,
    "employment_status": "employed",
    "loan_amount": 10000,
    "loan_purpose": "auto",
    "existing_debt": 25000,
    "credit_score": 650
  }'
