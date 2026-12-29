#include "link.h"

uint16_t crc16(const uint8_t *data, size_t n) {
    uint16_t crc = 0xffff;
    for (size_t i = 0; i < n; ++i) {
        crc ^= (uint16_t)data[i] << 8;
        for (unsigned j = 0; j < 8; ++j)
            crc = (uint16_t)((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0));
    }
    return crc;
}

void heartbeat(uint16_t seq, bool stop, uint8_t out[FRAME_SIZE]) {
    uint8_t raw[8] = {1, 1, (uint8_t)seq, (uint8_t)(seq >> 8), stop, 0};
    uint16_t crc = crc16(raw, 6);
    raw[6] = (uint8_t)crc;
    raw[7] = (uint8_t)(crc >> 8);
    size_t marker = 0;
    for (size_t i = 0; i < sizeof raw; ++i) {
        if (raw[i]) out[i + 1] = raw[i];
        else {
            out[marker] = (uint8_t)(i + 1 - marker);
            marker = i + 1;
        }
    }
    out[marker] = (uint8_t)(9 - marker);
    out[9] = 0;
}

bool receive(Monitor *m, const uint8_t *frame, size_t length, uint32_t now) {
    if (length != FRAME_SIZE || frame[9]) return false;
    uint8_t raw[8];
    size_t marker = 0;
    for (size_t i = 0; i < 9; ++i) {
        if (!frame[i]) return false;
        bool code = i == marker;
        if (code) marker += frame[i];
        if (i) raw[i - 1] = code ? 0 : frame[i];
    }
    if (marker != 9 || raw[0] != 1 || raw[1] != 1 || raw[4] > 1 || raw[5] ||
        crc16(raw, 6) != (raw[6] | (raw[7] << 8))) return false;
    uint16_t seq = raw[2] | (raw[3] << 8);
    uint16_t forward = seq - m->last_sequence;
    if (m->connected && (!forward || forward >= 0x8000)) return false;
    m->last_sequence = seq;
    m->connected = true;
    m->remote_stop = raw[4];
    m->heartbeat = now;
    return true;
}

bool must_stop(const Monitor *m, uint32_t now) {
    return !m->connected || !m->have_result || m->remote_stop || m->anomaly ||
        now - m->heartbeat >= LINK_TIMEOUT_MS || now - m->result >= RESULT_TIMEOUT_MS;
}
