/* Linux lab transmitter. Writes a heartbeat only for a fresh decision on stdin. */
#include "link.h"
#include <stdio.h>
#include <unistd.h>
#include <string.h>

int main(void) {
    char line[64];
    uint16_t seq = 0;
    while (fgets(line, sizeof line, stdin)) {
        uint8_t wire[FRAME_SIZE];
        /* The edge CLI sends compact line-delimited JSON. Fail closed. */
        bool clear = !strcmp(line, "clear\n");
        heartbeat(++seq, !clear, wire);
        if (write(STDOUT_FILENO, wire, sizeof wire) != sizeof wire) return 1;
    }
    return 0;
}
