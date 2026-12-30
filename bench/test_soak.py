import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

if __package__:
    from . import soak
else:
    import soak


class SoakTests(unittest.TestCase):
    def test_suspend_and_stall_invalidate_evidence(self):
        for gap in ((.04, 30, 30), (.04, .04, 30), (30, 30, 30)):
            with self.subTest(gap=gap):
                run = soak.Run(10, 'digest', start=(0, 0, 0))
                with self.assertRaisesRegex(RuntimeError, 'Frame gap'):
                    run.observe_time(gap)
                summary = run.summary()
                self.assertEqual(summary['max_gap_seconds'], 30)
                self.assertEqual(summary['monotonic_seconds'], gap[0])
                self.assertEqual(summary['wall_seconds'], gap[1])
                self.assertFalse(summary['host_gate'])
                self.assertFalse(summary['duration_24h'])

    def test_partial_line_times_out(self):
        read_fd, write_fd = os.pipe()
        with os.fdopen(read_fd, 'rb') as reader, os.fdopen(write_fd, 'wb', buffering=0) as writer:
            writer.write(b'{"sample":')
            with patch.object(soak, 'MAX_GAP_SECONDS', .02):
                with self.assertRaisesRegex(RuntimeError, 'Frame gap|Timed out'):
                    next(soak.samples(reader, soak.Run(10, 'digest')))

    def test_thresholds(self):
        run = soak.Run(40, 'digest', start=(0, 0, 0), frames=1000, recoveries=[1, 1000000],
                       causes=['SIGKILL', 'SIGSTOP'])
        for second in range(1, 41):
            run.observe_time((second,) * 3)
        self.assertFalse(run.summary()['host_gate'])
        self.assertTrue(run.summary(complete=True)['host_gate'])
        run.causes[0] = 'timeout_or_exit'
        self.assertFalse(run.summary(complete=True)['host_gate'])
        run.causes[0] = 'SIGKILL'
        run.misses = 1  # exactly 0.1% is a failure
        self.assertFalse(run.summary(complete=True)['host_gate'])
        run.misses = 0
        run.recoveries[1] += 1
        self.assertFalse(run.summary(complete=True)['host_gate'])
        run.recoveries.pop()
        self.assertFalse(run.summary(complete=True)['host_gate'])
        run.recoveries.append(10)
        run.frames -= 1
        self.assertFalse(run.summary(complete=True)['host_gate'])

    def test_24h_needs_unrounded_duration_and_finalization(self):
        run = soak.Run(86400, 'digest', start=(0, 0, 0))
        run.last = (86399.99999, 86400, 86400)
        self.assertFalse(run.summary(complete=True)['duration_24h'])
        run.observe_time((86400,) * 3)
        self.assertFalse(run.summary()['duration_24h'])
        self.assertTrue(run.summary(complete=True)['duration_24h'])

    def test_atomic_progress_and_interrupted_run(self):
        with TemporaryDirectory() as root:
            directory = Path(root)
            agent = directory / 'agent'
            agent.write_bytes(b'fixture')
            summary = directory / 'soak.json'

            def interrupted(stream, run):
                for i in range(300):
                    yield dict(sample=i, detected=bool(i % 2), heat=0, total_us=1, recovery_us=0)
                partial = json.loads(summary.read_text())
                self.assertFalse(partial['complete'])
                self.assertEqual(partial['frames'], 300)
                self.assertEqual(len((directory / 'soak.jsonl').read_text().splitlines()), 300)
                raise RuntimeError('Supervisor exited early')

            with patch.object(soak, 'AGENT', agent), patch.object(soak.subprocess, 'Popen'), \
                    patch.object(soak, 'samples', interrupted):
                with self.assertRaisesRegex(RuntimeError, 'Supervisor exited early'):
                    soak.main(10, directory)
            saved = json.loads(summary.read_text())
            self.assertFalse(saved['complete'])
            self.assertFalse(saved['host_gate'])
            self.assertEqual(saved['error'], 'Supervisor exited early')
            self.assertEqual(saved['binary_sha256'], soak.hashlib.sha256(b'fixture').hexdigest())
            with agent.open() as log, patch.object(soak.os, 'replace', side_effect=OSError('disk')):
                with self.assertRaises(OSError):
                    soak.checkpoint(summary, log, {'complete': True})
            self.assertEqual(json.loads(summary.read_text()), saved)


if __name__ == '__main__':
    unittest.main()
