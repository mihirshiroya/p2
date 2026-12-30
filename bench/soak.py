"""Sustained 30 Hz synthetic stream with two controlled child faults on Linux."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time


def main(seconds):
    start = time.monotonic()
    injected, recoveries = [], []
    frames = misses = 0
    hottest = 0
    directory = Path('build')
    summary = directory / 'soak.json'
    summary.write_text('{"complete":false}')
    with (directory / 'soak.jsonl').open('w') as log, subprocess.Popen(
            ['build/edge/edge-agent', 'pipeline', '2000000000'], stdout=subprocess.PIPE,
            text=True, env={**os.environ, 'EF_FRAME_INTERVAL_US': '33333', 'EF_SOAK_SECONDS': str(seconds)}) as proc:
        try:
            for line in proc.stdout:
                row = json.loads(line)
                if row['sample'] != frames or row['detected'] != bool(frames % 2):
                    raise RuntimeError('Missing or incorrect inference')
                frames += 1
                misses += row['total_us'] > 100000
                hottest = max(hottest, row['heat'])
                elapsed = time.monotonic() - start
                if row['recovery_us']:
                    recoveries.append(row['recovery_us'])
                    injected.append('SIGKILL' if len(injected) == 0 else 'SIGSTOP')
                    row['recovered_from'] = injected[-1]
                print(json.dumps(row), file=log)
                if frames % 300 == 0:
                    log.flush()
                if elapsed >= seconds:
                    break
            else:
                raise RuntimeError('Supervisor exited early')
        finally:
            proc.terminate()
            proc.wait(timeout=5)
    passed = frames >= seconds * 25 and len(recoveries) == 2 and max(recoveries) <= 1e6 and misses / frames < .001
    result = dict(complete=True, seconds=round(elapsed, 3), frames=frames, misses=misses,
                  miss_fraction=misses/frames, recovery_us=recoveries, faults=injected,
                  highest_heat=hottest, host_gate=passed, duration_24h=elapsed >= 86400)
    summary.write_text(json.dumps(result, indent=2))
    print(result)
    return not passed


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=int, default=86400)
    args = parser.parse_args()
    if args.seconds < 10:
        parser.error('Run for at least 10 seconds')
    raise SystemExit(main(args.seconds))
