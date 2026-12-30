# Source from the repository root. System toolchains remain usable without bootstrap.
if [[ -x .local/jdk/bin/java ]]; then
    export JAVA_HOME="$PWD/.local/jdk"
    export PATH="$JAVA_HOME/bin:$PATH"
fi
if [[ -x .local/maven/bin/mvn ]]; then export PATH="$PWD/.local/maven/bin:$PATH"; fi
if [[ -x .venv/bin/python3 ]]; then export PATH="$PWD/.venv/bin:$PATH"; fi
if [[ -n ${CODEX_PROXY_CERT:-} && -f /etc/ssl/certs/java/cacerts ]]; then
    export MAVEN_OPTS="${MAVEN_OPTS:-} -Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts"
    if [[ -f .local/cloud-settings.xml ]]; then
        export MAVEN_ARGS="-s $PWD/.local/cloud-settings.xml -Dmaven.repo.local=$PWD/.local/m2"
    fi
fi
