#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p ../build
cc -std=c11 -O2 -Wall -Werror link.c test.c -o ../build/link
../build/link
rt=../build/FreeRTOS-Kernel-11.2.0
if [ ! -d "$rt" ]; then
    curl -fsSL https://codeload.github.com/FreeRTOS/FreeRTOS-Kernel/tar.gz/refs/tags/V11.2.0 -o ../build/rtos.tgz
    echo 'e148d3a442ac7652c998e0a932c4cc2a3c6abff66a3a0a96a7678c0cd092d41c  ../build/rtos.tgz' | sha256sum -c -
    tar xzf ../build/rtos.tgz -C ../build
fi
port=$rt/portable/ThirdParty/GCC/Posix
cc -std=gnu11 -I. -Ihost -I"$rt/include" -I"$port" -pthread link.c tasks.c host/board.c \
   "$rt/tasks.c" "$rt/queue.c" "$rt/list.c" "$port/port.c" "$port/utils/wait_for_event.c" -o ../build/rtos
timeout 5 ../build/rtos
cc -std=c11 -Wall -Werror sender.c link.c -o ../build/sender
test "$(printf 'stop\nclear\n' | ../build/sender | wc -c)" -eq 20
