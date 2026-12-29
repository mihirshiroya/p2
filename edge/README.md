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
