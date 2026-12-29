"""Collect local evidence for a board run. A library alone is not a working accelerator."""
import ctypes
import ctypes.util
import json
import platform
import shutil
from pathlib import Path


def probe():
    libs = {lib: ctypes.util.find_library(lib)
            for lib in ('OpenCL', 'nvinfer', 'hailort', 'onnxruntime', 'cuda')}
    platforms = ctypes.c_uint(0)
    if libs['OpenCL']:
        ctypes.CDLL(libs['OpenCL']).clGetPlatformIDs(0, None, ctypes.byref(platforms))
    model = Path('/proc/device-tree/model')
    return dict(system=platform.platform(), arch=platform.machine(),
                board=model.read_text().rstrip('\0') if model.exists() else 'unknown',
                libraries=libs, opencl_platforms=platforms.value,
                tools={name: shutil.which(name) for name in
                       ('trtexec', 'hailortcli', 'STM32_Programmer_CLI', 'arm-none-eabi-gcc')},
                devices=[p.name for pattern in ('hailo*', 'nvhost*', 'ttyACM*', 'video*')
                         for p in Path('/dev').glob(pattern)])


if __name__ == '__main__':
    print(json.dumps(probe(), indent=2))
