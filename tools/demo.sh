#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
if [[ ! -s server/target/edgefabric.jar || ! -x web/node_modules/.bin/vite || ! -x .venv/bin/python3 ]]; then
    tools/setup.sh --console
fi
source tools/env.sh
mkdir -p .local
run=$(mktemp -d "$PWD/.local/demo-XXXXXX")
server_port=${EF_HTTP_PORT:-8090}
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
web_port=${EF_WEB_PORT:-5173}
python3 - "$server_port" "$web_port" <<'PY'
import socket, sys
for port in sys.argv[1:]:
    with socket.socket() as s:
        s.bind(("127.0.0.1", int(port)))
PY
export EF_SERVER="http://127.0.0.1:$server_port"
if [[ -z ${EF_ADMIN_PASSWORD:-} ]]; then
    export EF_ADMIN_PASSWORD=$(openssl rand -hex 16)
    printf '%s\n' "$EF_ADMIN_PASSWORD" > "$run/password"
fi
export EF_DEVICE_TOKEN=$(openssl rand -hex 32)
pids=()
cleanup() {
    for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done
    wait || true
    if [[ -f "$run/password" ]]; then unlink "$run/password"; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
java -jar server/target/edgefabric.jar --server.port="$server_port" --server.address=127.0.0.1 > "$run/server.log" 2>&1 &
pids+=("$!")
for i in {1..90}; do
    kill -0 "${pids[0]}" || { tail -25 "$run/server.log"; exit 1; }
    if curl -fsS "$EF_SERVER/api/v1/health" 2>/dev/null | grep -q '"up"'; then break; fi
    sleep 1
done
python3 - <<'PY'
import os, urllib.request, json
url = os.environ['EF_SERVER'] + '/api/v1/auth'
body = json.dumps(dict(username='admin',password=os.environ['EF_ADMIN_PASSWORD'])).encode()
with urllib.request.urlopen(urllib.request.Request(url, body, {'Content-Type':'application/json'}),timeout=20) as r:
    assert json.load(r)['role']=='ADMIN'
PY
unset EF_ADMIN_PASSWORD
EF_DEMO=1 EF_OUTBOX="$run/spool.sqlite" EF_SLOTS="$run/slots" python3 -u sim/device.py > "$run/sim.log" 2>&1 &
pids+=("$!")
unset EF_DEVICE_TOKEN
if [[ -f "$run/password" ]]; then
    echo "User admin. Read the generated local password from $run/password"
else
    echo "User admin. Use the configured password."
fi
echo "Logs in $run. Stop the demo with Ctrl+C."
cd web
EDGE_API_URL="$EF_SERVER" node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$web_port" --strictPort &
pids+=("$!")
wait -n
