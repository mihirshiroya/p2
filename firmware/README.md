# Test fixture only

Run `firmware/test.sh` on Linux for exhaustive single-bit corruption checks
and a four-task FreeRTOS V11.2 simulation. The mock BSP generates RMS samples
and a threshold trip. It does not measure the N6 or operate a physical relay.

## Port to an STM32N6

Import link.c and tasks.c into the supported Cube project. Use static
allocation, a 1 kHz tick, and a minimum of five priorities. Configure GPIO for
a de-energized stop at reset. Initialize an independent hardware watchdog and
implement the five extern hooks in tasks.c. Return one complete zero-delimited
frame at a time from a bounded UART DMA queue. Discard oversized frames until
the next delimiter. Provide fresh RMS data, replace the mock classifier with
the generated ST inference call, and return danger on inference error. Verify
stack watermarks on target. Call start_monitor before starting the scheduler,
leaving outputs in stop on any error.

The Linux sender accepts one decision per line. Only the exact line
`clear` permits a run, subject to a fresh local sensor result. Use the sender
with a test receiver or disconnected load. Configure both UARTs for raw 115200
8N1. A real integration must enforce a fresh deadline at the decision source
and latch stop until manual reset where required by the plant.

```sh
cc firmware/sender.c firmware/link.c -o build/sender
printf 'stop\n' | build/sender | od -Ax -tx1
```

The COBS frame carries version 1, type 1, little-endian sequence, stop flag,
reserved zero and CRC16-CCITT-FALSE. Accept only forward sequence numbers
within the 16-bit half range. Resynchronize sender restart under supervised
reset. Check timeout at 100 ms of missing heartbeat and 10 ms of stale
sensor data. CRC detects corruption, it provides no sender authentication.
Use only on a dedicated local harness. Scope sensor-to-GPIO timing, reset
and disconnect behavior with a dummy load before any hardware claim.
