#!/bin/bash
# Linux x86-64 developer bootstrap. All generated project files are ignored by Git.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local build
export npm_config_cache=${npm_config_cache:-$PWD/.local/npm-cache}
export PIP_CACHE_DIR=${PIP_CACHE_DIR:-$PWD/.local/pip-cache}
source tools/env.sh
if ! command -v javac >/dev/null; then
    [[ $(uname -sm) = 'Linux x86_64' ]] || { echo 'Install JDK 25'; exit 1; }
    url=https://download.oracle.com/java/25/latest/jdk-25_linux-x64_bin.tar.gz
    curl -fsSL "$url" -o build/jdk.tgz
    curl -fsSL "$url.sha256" -o build/jdk.sha
    echo "$(cut -d' ' -f1 build/jdk.sha)  build/jdk.tgz" | sha256sum -c -
    mkdir -p .local/jdk
    tar -xzf build/jdk.tgz --strip-components=1 -C .local/jdk
fi
if ! command -v mvn >/dev/null; then
    curl -fsSL https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.tar.gz -o build/maven.tgz
    echo 'bcfe4fe305c962ace56ac7b5fc7a08b87d5abd8b7e89027ab251069faebee516b0ded8961445d6d91ec1985dfe30f8153268843c89aa392733d1a3ec956c9978  build/maven.tgz' | sha512sum -c -
    mkdir -p .local/maven
    tar xzf build/maven.tgz --strip-components=1 -C .local/maven
fi
if [[ -n ${CODEX_PROXY_CERT:-} && -n ${HTTPS_PROXY:-} ]]; then
    python3 - <<'PY'
import os
import urllib.parse
from pathlib import Path
from xml.sax.saxutils import escape
proxy = urllib.parse.urlparse(os.environ['HTTPS_PROXY'])
Path('.local/cloud-settings.xml').write_text(
    f'<settings><proxies><proxy><id>cloud</id><active>true</active><protocol>http</protocol>'
    f'<host>{escape(proxy.hostname)}</host><port>{proxy.port or 80}</port>'
    '<nonProxyHosts>localhost|127.0.0.1</nonProxyHosts></proxy></proxies></settings>')
PY
fi
[[ -x .venv/bin/python3 ]] || python3 -m venv .venv
source tools/env.sh
python3 -m pip install -r sim/requirements.txt -r bench/requirements.txt cmake==4.5.2
npm --prefix web ci --no-audit
mvn -B -ntp -f server/pom.xml package
npm --prefix web run build
if [[ ${1:-} != --console ]]; then
    [[ -n ${ORT_ROOT:-} || -f build/ort/lib/libonnxruntime.so ]] || tools/ort.sh
    make test-sim test-edge
    firmware/test.sh
    npm --prefix web test
fi
