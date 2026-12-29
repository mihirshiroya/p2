#pragma once
#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>

#define FRAME_SIZE 10u
#define LINK_TIMEOUT_MS 100u
#define RESULT_TIMEOUT_MS 10u

typedef struct {
    uint32_t heartbeat, result;
    uint16_t last_sequence;
    bool connected, have_result, remote_stop, anomaly;
} Monitor;

/* Fixed wire format: COBS(version, type, seq_le16, flags, reserved, crc_le16), zero. */
uint16_t crc16(const uint8_t *data, size_t n);
void heartbeat(uint16_t seq, bool stop, uint8_t out[FRAME_SIZE]);
bool receive(Monitor *m, const uint8_t *frame, size_t length, uint32_t now);
bool must_stop(const Monitor *m, uint32_t now);
