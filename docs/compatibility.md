# Hardware qualification

Run `python3 tools/probe.py` on each Linux host and retain its JSON with the
benchmark output. Check the physical board marking, cooling, supply and installed
image before choosing an SDK. A detected library does not establish device support.

| Target | Candidate stack | Evidence | Model latency |
|---|---|---|---|
| x86_64 Debian 13 | ONNX Runtime 1.22.0 CPU | No camera, OpenCL platform or accelerator device exposed | Use host benchmark |
| Jetson Orin Nano 8 GB | JetPack 7.2.2, TensorRT FP16/INT8, ORT CPU | Unverified, fall back to 6.2.3 if incompatible | Pending |
| Pi 5 + AI HAT+ 26 TOPS | 64-bit Pi OS, Hailo-8, HailoRT + HEF | Unverified, match firmware to SDK | Pending |
| NUCLEO-N657X0-Q or STM32N6570-DK | ST Edge AI Core, FreeRTOS, Neural-ART | Board and BSP unconfirmed | Pending |

## Lab procedure

1. Confirm vendor support for the exact board revision. Use the vendor image
   and validation example before building a custom runtime. Record OS, SDK,
   driver, firmware, clocks, ambient temperature and power mode. Validate
   OpenCL with an actual platform and device before enabling this optional path.
2. For person detection use a licensed small detector such as SSD MobileNet V2.
   Freeze the source digest, labels, input normalization, NMS settings and 200
   independently labelled zone frames. Keep calibration frames disjoint.
   Do not substitute synthetic fixtures for detector accuracy results.
3. Run the same frames with CPU ORT, a locally built TensorRT engine and an
   offline-compiled Hailo-8 HEF. Report p50/p95/p99 after separate warm-up,
   throughput, accuracy drop vs CPU, and energy from synchronized power samples.
   Use the ST example then the vibration model on the MCU. Measure sensor and
   relay edges externally with the actuator disconnected.
4. Freeze versions only after parity, latency and fault gates pass. No physical
   safety claim follows from these tests. Keep the relay on a test load.
