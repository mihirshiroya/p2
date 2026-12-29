#!/bin/sh
# Install the pinned Linux x86-64 development archive under build/.
set -eu
cd "$(dirname "$0")/.."
test "$(uname -sm)" = 'Linux x86_64' || { echo 'Provide ORT_ROOT for your board instead.' >&2; exit 1; }
mkdir -p build/ort
curl -fsSL https://github.com/microsoft/onnxruntime/releases/download/v1.22.0/onnxruntime-linux-x64-1.22.0.tgz -o build/ort.tgz
echo '8344d55f93d5bc5021ce342db50f62079daf39aaafb5d311a451846228be49b3  build/ort.tgz' | sha256sum -c -
tar xzf build/ort.tgz -C build/ort --strip-components=1
