# EdgeFabric

EdgeFabric is an edge inference and fleet management demonstrator. The Linux
runtime executes ONNX inference locally. The Spring Boot control plane manages
the registry, signed rollouts and telemetry. A React console connects to the
API and displays a live fleet of three simulated devices.

[Watch the 25-second console demo](docs/demo.mp4) ·
[Read the qualification record](docs/qualification.md) ·
[Check hardware requirements](docs/compatibility.md)

**Lab use only.** The included model detects bright regions in grayscale
fixtures. It cannot recognize people. Never use this project to protect a
person or control industrial equipment.

## Start the console, server and simulator

On Linux x86-64 install Bash, Make, Python 3.12 with venv, Node 24 with npm,
curl, tar and OpenSSL. Use JDK 25 and Maven 3.9.11. The bootstrap can download
these last two locally if javac or Maven is absent. From the repository root run

```sh
make demo
```

The first run installs dependencies and builds missing components. Use the
local Vite address printed in the terminal (default port 5173). Sign in as
`admin` using the password in the private file whose path the launcher prints.
Alternatively supply `EF_ADMIN_PASSWORD` before startup. Use a private,
unique password of 12–72 bytes. Stop with Ctrl+C. By default the API uses
loopback port 8090 and an in-memory database. A restart creates a fresh demo.
Override both ports with `EF_HTTP_PORT` and `EF_WEB_PORT`. Run `make setup`
after changing dependencies or server sources to refresh built assets.

1. Open **Fleet** and select a device for live latency and scheduling data.
2. In **Simulator**, inject heat on the loading bay, observe **Alerts**, then
   restore normal operation. Offline injection pauses uploads for 20 seconds
   per command poll. Simulator faults affect synthetic readings.
3. Register `models/zone.onnx` under **Models** as a CPU variant. Use positive
   latency and nonnegative energy, with accuracy as a fraction. These are
   operator-supplied profile inputs. Select the two CPU devices for a rollout.
   The first is the canary. A failed check triggers a signed rollback.
4. Create two reports under **Benchmarks** and compare their telemetry
   windows. The console playground estimates placement. For measured inference
   and graph-cut comparisons run the host suite below.

## Build and test the whole host stack

Add a C++20 compiler, a C11 compiler and Git. The installer creates a private
Python environment and uses pinned ORT and FreeRTOS archives. GoogleTest is
fetched with a checksum if absent. On ARM supply ORT_ROOT and your board SDKs.
Use a Chromium installation or run `npx playwright install chromium` inside web
before the browser test.

```sh
make setup
source tools/env.sh
build/edge/edge-agent probe
build/edge/edge-agent infer 200
build/edge/edge-agent schedule
build/edge/edge-agent pipeline 60
build/edge/edge-agent fault
tools/test-tls.sh
tools/integration.sh
make bench
python3 bench/soak.py --seconds 90
```

The last command runs a timing gate and can return nonzero on a shared machine.
Omit `--seconds` for 24 hours. Allow at least 2 GB for the JSONL trace. Keep
that machine dedicated to testing. The test runs a paced synthetic CPU stream,
kills its isolated child at one third and stops the replacement at two thirds.
It checks every result, measures deadline misses and records recovery times.
The 25 FPS floor in this harness detects stalls in the 30 Hz paced input.
The separate strict throughput gate in the benchmark uses the 30 FPS target.
Neither includes real camera exposure, serial transit or physical actuation.

| Directory | Development entry point |
| --- | --- |
| [edge](edge/README.md) | C++ CLI, CPU and optional vendor adapters, pipeline, recovery and policy |
| [firmware](firmware/README.md) | COBS/CRC link, FreeRTOS tasks, host BSP and board porting instructions |
| [server](server/README.md) | Spring Boot, Flyway, authenticated API, certificate pins, SSE and webhooks |
| [web](web/README.md) | React 19, TypeScript, TanStack Query and Recharts |
| [bench](bench/README.md) | Repeatable workloads, regression checks, raw traces, HTML and PDF |
| proto, sim | Shared gRPC messages, local telemetry outbox and A/B package client |

## Operating modes

The default demo uses local HTTP, a session-specific JWT key, an ephemeral
Ed25519 key pair and a separate randomly generated simulator credential.
With `EF_DEMO=1` the simulator obtains its initial verification key from the
local API. Never use this provisioning shortcut or a shared simulator token
on an untrusted network. For physical devices follow the [security notes](docs/security.md).

For containers, first build the server with `make setup`. Supply
`EF_ADMIN_PASSWORD` and `EF_DEVICE_TOKEN` securely, then run
`docker compose -f deploy/compose.yaml up --build`. For a persistent lab add
`-f deploy/timescale.yaml` before `up`, and supply `EF_DB_PASSWORD`,
`EF_SIGNING_KEY` and `EF_PUBLIC_KEY` as described in the server guide.
Keep the key pair stable across restarts. Use a distinct Compose project name
for persistent and ephemeral stacks. The stack requires registry access.
Vite is a development server. Deploy static assets behind HTTPS for non-local use.

## Hardware lab

The nightly workflow is disabled until the repository variable
`EF_ENABLE_LAB` is set to `true`. Register trusted ARM64 Linux runners
labelled jetson and pi with vendor tools, the pinned ORT_ROOT, a separate
EF_MODELS directory containing the compiled artifacts and manifest, and the
Python benchmark dependencies. Use isolated runners for trusted main builds
only. No workflow flashes a device. The MCU still requires a physical board
port and separate timing measurements.
