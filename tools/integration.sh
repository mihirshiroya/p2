#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
export EF_ADMIN_PASSWORD=$(openssl rand -hex 24)
export EF_DEVICE_TOKEN=$(openssl rand -hex 32)
export EF_SERVER=http://127.0.0.1:18091 EDGE_API_URL=http://127.0.0.1:18091 EF_DEMO=1
java -jar server/target/edgefabric.jar --server.address=127.0.0.1 --server.port=18091 > build/integration.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
curl -fsS --retry 60 --retry-connrefused --retry-delay 1 "$EF_SERVER/api/v1/health" 2>/dev/null ||
    { tail -30 build/integration.log; exit 1; }
PYTHONPATH=sim python3 tools/rollout_smoke.py
if [[ ${1:-} != --api-only ]]; then
    npm --prefix web run test:e2e
fi
