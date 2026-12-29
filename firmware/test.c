#include "link.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    Monitor m = {0};
    assert(must_stop(&m, 0));
    assert(crc16((const uint8_t *)"123456789", 9) == 0x29b1);
    uint8_t wire[FRAME_SIZE];
    for (unsigned seq = 0; seq <= 65536; ++seq) {
        heartbeat(seq, seq & 1, wire);
        for (unsigned bit = 0; bit < FRAME_SIZE * 8; ++bit) {
            wire[bit / 8] ^= 1 << (bit % 8);
            assert(!receive(&m, wire, sizeof wire, 50));
            wire[bit / 8] ^= 1 << (bit % 8);
        }
        assert(receive(&m, wire, sizeof wire, 50));
        assert(!receive(&m, wire, sizeof wire, 51));
        m.have_result = true;
        m.result = 50;
        assert(must_stop(&m, 50) == (seq & 1));
    }
    assert(!receive(&m, wire, 2, 51));
    assert(must_stop(&m, 60));
    m.result = 149;
    assert(!must_stop(&m, 149));
    assert(must_stop(&m, 150));
    m.result = m.heartbeat = UINT32_MAX - 5;
    assert(!must_stop(&m, 2));
    m.anomaly = true;
    assert(must_stop(&m, 2));
    puts("PASS: CRC, all sequence values, bit flips, replay, link loss, stale inference, tick wrap");
}
