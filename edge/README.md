# Linux edge agent

Use GCC 12+ or Clang with C++20, CMake 3.22+, the ONNX Runtime C++ distribution
(tested with 1.22.0) matching the host architecture, and GoogleTest (downloaded
with hash verification if missing). From the repository root run

```sh
cmake -S edge -B build/edge -DORT_ROOT=/path/to/onnxruntime -DCMAKE_BUILD_TYPE=Release
cmake --build build/edge -j2
ctest --test-dir build/edge --output-on-failure
build/edge/edge-agent probe
build/edge/edge-agent infer 200
build/edge/edge-agent bench 100
```

The ONNX smoke fixture tests a bright region on a 32×32 grayscale image.
It cannot recognize people. The checked-in fixture can be regenerated with
`python models/generate.py` using onnx 1.17. The input argument for infer
is an 8-bit gray value repeated across the image. The maximum 8×8 tile average
is compared against the manifest threshold. Set EF_MODELS to relocate the model
directory. Manifest fields are logical name, processor, precision, relative
path and threshold. Benchmark emits one JSON object per sample including ten
negative-index warm-up samples. Timing includes async dispatch and excludes model load.

## Optional vendor builds

For Jetson add `-DEF_TRT=ON` with TensorRT 10 and CUDA installed. Build on
the target with `trtexec --onnx=models/zone.onnx --fp16 --saveEngine=models/zone.engine`.
For INT8 use a calibrated Q/DQ model and update the manifest precision. The
engine must retain static linear FP32 input and output tensors named image
and score. On Pi add `-DEF_HAILO=ON` with HailoRT 4.x and supply
`models/zone.hef` compiled offline using Hailo DFC with the matching 32×32×1
input and scalar output. Verify operator support before deployment. Only use
trusted artifacts. Neither SDK nor the board-specific artifacts are bundled.

Append cpu, gpu or npu to infer or bench after the numeric argument.
Missing backends fail explicitly. The conformance test compares each available
backend against 200 synthetic constant images (absolute error ≤0.02). Hardware
and SDK builds require separate validation on the actual boards.

## Local process pipeline

Run `build/edge/edge-agent pipeline 200 cpu` for alternating dark and bright
1080p RGB frames, or feed raw RGB24 frames from a camera to stdin, e.g.

```sh
ffmpeg -f v4l2 -i /dev/video0 -frames:v 60 -s 1920x1080 -pix_fmt rgb24 -f rawvideo - | build/edge/edge-agent camera 60 cpu
```

Each invocation starts one isolated worker for the requested backend. Capture
and thresholding overlap with worker preprocessing and inference. A three-slot
shared anonymous mapping is inherited by the worker. Sequence numbers cross
a bounded local socket. Slot ownership prevents overwrite until completion.
Handoff time is from publication to worker receipt, including queueing.
Capture into mapped memory and transfers to accelerator device memory may
still copy bytes. No DMA-BUF import or camera hardware is assumed.

## Admission

`edge-agent schedule` prints the decisions for a simulated burst. It uses
illustrative profiles, class then EDF ordering, one reserved critical slot,
a 10 ms limit on batch blocking and the application's accuracy floor. A
critical request with no feasible finish can use the fastest healthy variant
meeting the floor until it becomes stale. The camera and synthetic pipelines
use the selected worker's real queue depth and one critical stream with a
100 ms inference deadline after capture. The initial latency estimate is
5 ms. This is a soft deadline, with no kernel scheduling guarantees.

## Thermal and power policy

Set EF_BOARD=pi for 70/78/82 °C thresholds (default 70/80/90), EF_WATTS for
the noncritical budget (default 15), EF_TEMP_PATH to a millidegree sensor
(default thermal zone 0), and EF_POWER_PATH to a microwatt sensor. Missing
temperature leaves the previous state unchanged, initially normal. Reported
energy is a point estimate from sampled board power times inference duration.
Without a meter it is null. Heat levels 0–3 correspond to normal through
critical. The scheduler limits batch depth at warm, suspends batch at hot,
and admits only critical work at the highest level. Critical work is exempt
from power capping. The synthetic profile table is for tests only.

## Failure drills

`edge-agent fault` kills a warmed CPU child. `edge-agent hang` stops it
without closing its socket. The supervisor requires a liveness acknowledgement
within 20 ms and then a result within 45 ms for paced, camera or single
requests. Saturated multi-frame runs use 300/400 ms. Two spare CPU workers
load and warm the model before capture, trading memory and startup time for
lower recovery latency. The supervisor reaps a failed child before replaying
slots on a spare. A failed
accelerator remains quarantined for the pipeline lifetime. The third failure before 60 seconds of healthy service replenishes the spares
opens the circuit and exits nonzero, exercised by `edge-agent crash-loop`.
The fault commands measure recovery through receipt of the replacement score.
The watchdog runs while the supervisor is polling for a result. Camera input
must continue to arrive. The OS can still delay scheduling past the deadline.

## Profile a fixed graph cut

`edge-agent partition 1000` measures the full model against separate ONNX
sessions for tile averaging and global maximum. Ten warm-up pairs precede the
samples. Each pair runs both plans in alternating order, checks score agreement
to 1e-5 and includes intermediate materialization. The scheduler sees the
split plan only if its end-to-end p99 is lower. CPU is the default for both
parts. With a CUDA-enabled ORT distribution, `edge-agent partition 1000 gpu`
requires the full model and the first part to use CUDA. The second part stays
on CPU and the timed interval includes device-to-host transfer.

The streaming worker updates its admission estimate from the nearest-rank
p99 of its last 128 preprocessor and inference times, adding a 10% margin.
The selected graph cut applies only to this profiling exercise. These numbers
do not measure a trained detector or imply a production frame-rate guarantee.
