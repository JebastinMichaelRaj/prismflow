#!/usr/bin/env bash
# Seeds a throw-away database, boots the API on :4010 and runs the frontend contract tests against it.
# Requires MongoDB running as a replica set (see README). Usage: ./scripts/verify-contract.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export MONGODB_URI="${CONTRACT_MONGODB_URI:-mongodb://127.0.0.1:27017/prismflow_contract?replicaSet=rs0}"
export NODE_ENV=development PORT=4010 BCRYPT_ROUNDS=4 UPLOAD_DIR=uploads-contract CLIENT_URL=http://localhost:5173 AUTH_RATE_LIMIT_MAX=5000
cd "$ROOT/backend"
npx tsx src/scripts/seed.ts >/dev/null
npx tsx src/server.ts > /tmp/prismflow-contract-api.log 2>&1 &
API=$!
trap 'kill $API 2>/dev/null || true; rm -rf "$ROOT/backend/uploads-contract"' EXIT
for _ in $(seq 1 40); do curl -sf http://localhost:4010/api/health >/dev/null && break; sleep 0.5; done
cd "$ROOT/frontend"
VITE_API_URL=http://localhost:4010/api npx vitest run src/tests/contract.test.ts
