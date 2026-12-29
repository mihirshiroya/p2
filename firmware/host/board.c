#include "FreeRTOS.h"
#include "task.h"
#include "link.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

extern bool start_monitor(void);
static bool ran, tripped;
static unsigned feeds;

bool uart_read_frame(uint8_t frame[FRAME_SIZE]) {
    uint32_t t = xTaskGetTickCount();
    if (t >= 60) return false;
    heartbeat(t, false, frame);
    return true;
}
bool sensor_read(float *rms) {
    uint32_t t = xTaskGetTickCount();
    *rms = t >= 25 && t < 50 ? 5 : 1;
    return true;
}
bool model_anomaly(float rms) { return rms > 3; }
void watchdog_feed(void) { ++feeds; }
void relay_stop(bool stop) {
    if (!stop) ran = true;
    if (feeds && stop && ran && xTaskGetTickCount() < 50) tripped = true;
    if (feeds && xTaskGetTickCount() > 170) {
        assert(ran && tripped && stop);
        puts("PASS: FreeRTOS sensor, anomaly and UART timeout");
        exit(0);
    }
}
int main(void) {
    assert(start_monitor());
    vTaskStartScheduler();
    return 1;
}
