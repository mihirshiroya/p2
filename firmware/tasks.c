#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include "link.h"

_Static_assert(configTICK_RATE_HZ == 1000, "requires a 1 ms tick");
typedef struct { uint32_t at; float rms; } Sample;

/* Port these hooks to the BSP. UART and ADC reads must not block. */
extern bool uart_read_frame(uint8_t frame[FRAME_SIZE]);
extern bool sensor_read(float *rms);
extern bool model_anomaly(float rms);
extern void relay_stop(bool stop);
extern void watchdog_feed(void);

static Monitor monitor;
static QueueHandle_t latest;
static StaticQueue_t buffer;
static uint8_t storage[sizeof(Sample)];

static void link_task(void *unused) {
    (void)unused;
    uint8_t frame[FRAME_SIZE];
    for (;;) {
        if (uart_read_frame(frame)) {
            taskENTER_CRITICAL();
            receive(&monitor, frame, sizeof frame, xTaskGetTickCount());
            taskEXIT_CRITICAL();
        }
        vTaskDelay(1);
    }
}

static void sense(void *unused) {
    (void)unused;
    TickType_t wake = xTaskGetTickCount();
    for (;;) {
        Sample item = {.at = xTaskGetTickCount()};
        if (sensor_read(&item.rms)) xQueueOverwrite(latest, &item);
        xTaskDelayUntil(&wake, 4);
    }
}

static void infer(void *unused) {
    (void)unused;
    Sample item;
    for (;;) {
        if (xQueueReceive(latest, &item, portMAX_DELAY) != pdTRUE) continue;
        bool danger = model_anomaly(item.rms);
        taskENTER_CRITICAL();
        monitor.anomaly = danger;
        monitor.have_result = true;
        monitor.result = item.at;
        taskEXIT_CRITICAL();
    }
}

static void actuate(void *unused) {
    (void)unused;
    for (;;) {
        taskENTER_CRITICAL();
        bool stop = must_stop(&monitor, xTaskGetTickCount());
        taskEXIT_CRITICAL();
        relay_stop(stop);
        watchdog_feed();
        vTaskDelay(1);
    }
}

bool start_monitor(void) {
    static StaticTask_t tasks[4];
    static StackType_t stacks[4][1024];
    TaskFunction_t run[] = {link_task, infer, sense, actuate};
    const char *names[] = {"link", "infer", "sense", "actuate"};
    relay_stop(true);
    latest = xQueueCreateStatic(1, sizeof(Sample), storage, &buffer);
    if (!latest) return false;
    for (unsigned i = 0; i < 4; ++i)
        if (!xTaskCreateStatic(run[i], names[i], 1024, NULL, i + 1, stacks[i], &tasks[i]))
            return false;
    return true;
}
