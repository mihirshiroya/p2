"""Paced synthetic stream with two controlled child faults on Linux."""
import argparse
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import select
import subprocess
import tempfile
import time


AGENT = Path('build/edge/edge-agent')
# Allow a full one-second recovery plus scheduling jitter, never prolonged silence.
MAX_GAP_SECONDS = 2.0


def clocks():
    # Linux CLOCK_MONOTONIC omits suspend. CLOCK_BOOTTIME includes it even
    # when wall time is being corrected by the system.
    return time.monotonic(), time.time(), time.clock_gettime(time.CLOCK_BOOTTIME)


@dataclass
class Run:
    requested: int
    binary_sha256: str
    start: tuple = field(default_factory=clocks)
    frames: int = 0
    misses: int = 0
    hottest: int = 0
    max_gap: float = 0
    recoveries: list = field(default_factory=list)

    causes: list = field(default_factory=list)

    def __post_init__(self):
        self.last = self.start

    def observe_time(self, now):
        self.max_gap = max(self.max_gap, *(end - begin for end, begin in zip(now, self.last)))
        self.last = now
        if self.max_gap > MAX_GAP_SECONDS:
            raise RuntimeError(f'Frame gap {self.max_gap:.3f}s exceeds {MAX_GAP_SECONDS}s')

    def record(self, row):
        if row['sample'] != self.frames or row['detected'] is not bool(self.frames % 2):
            raise RuntimeError('Missing or incorrect inference')
        for key in ('total_us', 'recovery_us'):
            if not math.isfinite(row[key]) or row[key] < 0:
                raise RuntimeError('Invalid timing')
        self.frames += 1
        self.misses += row['total_us'] > 100000
        self.hottest = max(self.hottest, row['heat'])
        if row['recovery_us']:
            self.recoveries.append(row['recovery_us'])
            self.causes.append(row['recovery_cause'])
            row['recovered_from'] = self.causes[-1]

    def summary(self, complete=False, error=None):
        mono, wall, boot = (end - begin for end, begin in zip(self.last, self.start))
        fraction = self.misses / self.frames if self.frames else None
        continuous = self.max_gap <= MAX_GAP_SECONDS
        passed = (complete and continuous and mono >= self.requested and self.frames >= self.requested * 25
                  and len(self.causes) == len(self.recoveries)
                  and [c for c in self.causes if c != 'timeout_or_exit'] == ['SIGKILL', 'SIGSTOP']
                  and max(self.recoveries) <= 1e6 and fraction < .001)
        return dict(complete=complete, error=error, binary_sha256=self.binary_sha256,
                    started_utc=datetime.fromtimestamp(self.start[1], timezone.utc).isoformat(),
                    requested_seconds=self.requested, seconds=round(mono, 3),
                    monotonic_seconds=mono, wall_seconds=wall, boottime_seconds=boot,
                    max_gap_seconds=self.max_gap, gap_limit_seconds=MAX_GAP_SECONDS,
                    frames=self.frames, misses=self.misses, miss_fraction=fraction,
                    recovery_us=self.recoveries, faults=self.causes, highest_heat=self.hottest,
                    host_gate=passed, duration_24h=complete and continuous and min(mono, wall, boot) >= 86400)


def checkpoint(path, log, result):
    # Make the underlying samples durable before advertising them in the summary.
    log.flush()
    os.fsync(log.fileno())
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as temp:
        try:
            json.dump(result, temp, indent=2, allow_nan=False)
            temp.flush()
            os.fsync(temp.fileno())
            os.replace(temp.name, path)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def samples(stream, run):
    # A blocking readline can hang indefinitely on a partial frame. Keep a
    # deadline for the next complete line, even if the child is still alive.
    pending = b''
    while True:
        remaining = run.last[0] + MAX_GAP_SECONDS - time.monotonic()
        ready, _, _ = select.select([stream], [], [], max(0, remaining))
        if not ready:
            run.observe_time(clocks())
            raise RuntimeError('Timed out waiting for frame')
        data = os.read(stream.fileno(), 65536)
        if not data:
            raise RuntimeError('Supervisor exited early')
        lines = (pending + data).split(b'\n')
        pending = lines.pop()
        if len(pending) > 65536:
            raise RuntimeError('Oversized frame')
        for line in lines:
            run.observe_time(clocks())
            yield json.loads(line)


def main(seconds, directory=Path('build')):
    summary = directory / 'soak.json'
    run = Run(seconds, hashlib.sha256(AGENT.read_bytes()).hexdigest())
    with (directory / 'soak.jsonl').open('w') as log:
        checkpoint(summary, log, run.summary())
        try:
            with subprocess.Popen(
                    [AGENT, 'pipeline', '2000000000'], stdout=subprocess.PIPE,
                    env={**os.environ, 'EF_FRAME_INTERVAL_US': '33333', 'EF_SOAK_SECONDS': str(seconds)}) as proc:
                try:
                    for row in samples(proc.stdout, run):
                        run.record(row)
                        print(json.dumps(row, allow_nan=False), file=log)
                        if run.frames % 300 == 0:
                            checkpoint(summary, log, run.summary())
                        if run.last[0] - run.start[0] >= seconds:
                            break
                finally:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        raise
        except (Exception, KeyboardInterrupt) as error:
            checkpoint(summary, log, run.summary(error=str(error) or type(error).__name__))
            raise
        result = run.summary(complete=True)
        checkpoint(summary, log, result)
    print(result)
    return not result['host_gate']


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=int, default=86400)
    args = parser.parse_args()
    if args.seconds < 10:
        parser.error('Run for at least 10 seconds')
    raise SystemExit(main(args.seconds))
