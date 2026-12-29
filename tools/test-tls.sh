#!/bin/bash
# Start a disposable control plane with a short-lived test CA and exercise rotation.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
d=$(mktemp -d)
cleanup() {
    if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
    find "$d" -type f -delete
    rmdir "$d"
}
trap cleanup EXIT
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 1 -subj /CN=Lab-CA \
    -keyout "$d/ca.key" -out "$d/ca.pem"
for n in server device rotated; do
    openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=$n" \
        -keyout "$d/$n.key" -out "$d/$n.csr"
    echo "subjectAltName=DNS:localhost" > "$d/ext"
    openssl x509 -req -in "$d/$n.csr" -CA "$d/ca.pem" -CAkey "$d/ca.key" -CAcreateserial \
        -days 1 -extfile "$d/ext" -out "$d/$n.pem"
done
export EF_GRPC_CERT=$d/server.pem EF_GRPC_KEY=$d/server.key EF_GRPC_CA=$d/ca.pem EF_GRPC_PORT=19090
export EF_ADMIN_PASSWORD=$(openssl rand -hex 24)
export PYTHONPATH=build/proto:tools
java -jar server/target/edgefabric.jar --server.port=18090 --server.address=127.0.0.1 > build/mtls.log 2>&1 &
pid=$!
curl -fsS --retry 60 --retry-connrefused --retry-delay 1 http://127.0.0.1:18090/api/v1/health 2>/dev/null || { tail -30 build/mtls.log; exit 1; }
python3 tools/test_tls.py "$d"
