# EdgeFabric qualification record

**Status — host demonstrator, v1.0 withheld.** The measurements cover a
synthetic brightness model running on a shared Linux x86-64 CPU. They cannot
establish industrial safety, real detector accuracy or board performance.

## Verification by milestone

| Steps | Verified here | Outstanding |
|---|---|---|
| 1–2 | Linux probe, protobuf exchange, buffered replay, Compose configuration | Real board bring-up, full Compose launch, hosted CI status |
| 3–5 | CPU ORT, 200 synthetic inputs, shared frame ring, RGB24 stdin, vendor header checks | Jetson and Hailo engines, hardware accuracy parity, camera and DMA integration |
| 6 | FreeRTOS Linux harness, CRC corruption, heartbeat loss and stale inference | MCU BSP, ST inference and watchdog integration, 10 ms scope measurement |
| 7–9 | Priority and deadline decisions, heat hysteresis, power policy, worker kill and hang | Calibrated board profiles, sustained mixed workloads and power measurements |
| 10 | Two JUnit tests on H2 and again on PostgreSQL with TimescaleDB, live SSE, mTLS rotation and revocation | External identity provider and production provisioning |
| 11 | Web build, three Vitest tests and Playwright enrollment through alert | Browser playground estimates placement only |
| 12 | Five simulator tests including signature and resume checks, two-target canary and automatic rollback | Device installation of arbitrary signed variants and verified MCU update path |
| 13–14 | Fourteen C++ tests, CPU graph split comparison, two fault runs and one-command demo | Timing gates below, cross-processor partition validation and 24-hour hardware soak |

## Measured outcomes

The [final report](results/final.pdf) and [JSON](results/final.json) cover
three repeats of 300 frames each after separate warm-ups. The dirty revision
suffix denotes changes under test ahead of the step 14 commit. The report
includes a binary digest. The previous [saturation run](results/saturation-before.json)
used the same fixture with a separate CPU execution thread inside the worker.

| Metric | Final measurement | Gate |
|---|---:|---|
| Scheduler p99 | 1.182 µs | Passed 500 µs |
| Frame publication to worker p99 including queueing | 1,382.53 µs | Failed 200 µs |
| Pooled frame p99 | 5.734 ms | Host only, no relay |
| Repeat p99 spread | 20.5% | Failed 15% screening threshold |
| Median repeat p99 vs previous run | Regression | Failed 15% tolerance |
| Single vs split p99 | 8.052 vs 86.901 µs | Keep single on this run |

The regression gate compares medians of individual repeat p99 values.
The pooled p99 covers all frames together. These statistics can move in
different directions. Shared machine load was uncontrolled.

Each paced run injected SIGKILL and SIGSTOP. [Before](results/soak-before.json)
the direct worker call, 4 of 2,601 frames exceeded 100 ms (0.154%).
[After](results/soak-after.json), 36 of 2,436 exceeded 100 ms (1.478%).
Recovery took 861 ms and 615 ms in the second run. Both runs exceeded the
0.1% miss limit. Each lasted 90 seconds. No sustained improvement is established.

Repeat on dedicated hardware using the [lab procedure](compatibility.md)
and [benchmark instructions](../bench/README.md). Record clocks, thermals,
energy, accuracy and end-to-end relay timing independently. Withhold release
until the remaining acceptance tests and long soak have evidence.
