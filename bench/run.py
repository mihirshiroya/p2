"""Record raw traces, compare partition plans, and gate repeatable host runs."""
import argparse
import datetime
import hashlib
import html
import json
import math
import os
from pathlib import Path
import platform
import resource
import statistics
import subprocess
import time

from reportlab.pdfgen.canvas import Canvas

AGENT = 'build/edge/edge-agent'
STAGES = ('capture_us', 'handoff_us', 'scheduler_us', 'pre_us', 'infer_us', 'post_us', 'total_us')


def distribution(values):
    ordered = sorted(values)
    if not ordered or any(v < 0 or not math.isfinite(v) for v in ordered):
        raise ValueError('Missing or invalid timings')
    return {f'p{q}': ordered[math.ceil(len(ordered) * q / 100) - 1] for q in (50, 95, 99)}


def run(*args):
    output = subprocess.check_output([AGENT, *map(str, args)], text=True, timeout=180)
    return [json.loads(line) for line in output.splitlines()]


def render(report, out):
    rows = [[name[:-3], *[f'{v:,.3f}' for v in dist.values()]]
            for name, dist in report['pipeline'].items()]
    info = report['host']
    notes = [
        f"{report['utc']}   /   {report['revision']}   /   {report['arch']}",
        f"{info['cpu']}   /   {report['samples']} frames x {report['repeats']} repeats   /   10 warm-ups per run",
        f"Ambient C: {report['ambient_c']}   /   Power mode: {report['power_mode']}   /   Energy mJ per inference: {report['energy_mj']}",
        f"Median throughput including startup: {report['fps']:.1f} FPS   /   Peak child RSS: {report['rss_kib']} KiB",
        f"Worker restart: {report['recovery_ms']:.2f} ms   /   p99 spread relative to median: {report['spread']:.1%}",
        f"Partition p99 (us): single {report['single']:.3f}, split {report['split']:.3f}   /   Preferred: {report['plan']}",
        'Synthetic 1080p RGB frames and a 32 x 32 brightness fixture. No physical relay or camera.',
        'Checks requested: ' + (', '.join(report['checks']) or 'functional only'),
        'Failed checks: ' + (', '.join(report['failures']) or 'none'),
    ]
    labels = ['Stage (us)', 'p50', 'p95', 'p99']
    table = ''.join('<tr>' + ''.join(f'<td>{item}</td>' for item in row) + '</tr>' for row in [labels, *rows])
    title = 'EdgeFabric  /  CPU pipeline'
    out.with_suffix('.html').write_text(
        '<!doctype html><meta charset="utf-8"><title>EdgeFabric report</title><style>'
        'body{max-width:52rem;margin:4rem auto;color:#142847;font:17px system-ui}table{width:100%;border-collapse:collapse}'
        'td{padding:12px;text-align:right}td:first-child{text-align:left}tr:nth-child(even){background:#eef3fa}'
        'tr:first-child{background:#153668;color:white}</style>'
        f'<h1>{title}</h1><table>{table}</table>' + ''.join(f'<p>{html.escape(n)}</p>' for n in notes))
    pdf = Canvas(str(out.with_suffix('.pdf')), pagesize=(650, 660))
    pdf.setTitle(title)
    pdf.setFillColor('#143668')
    pdf.setFont('Helvetica-Bold', 24)
    pdf.drawString(40, 595, title)
    for index, row in enumerate([labels, *rows]):
        y = 532 - index * 32
        pdf.setFillColor('#143668' if index == 0 else ('#eef3fa' if index % 2 else '#ffffff'))
        pdf.rect(40, y-10, 570, 32, fill=1, stroke=0)
        pdf.setFillColor('#ffffff' if index == 0 else '#143668')
        pdf.setFont('Helvetica-Bold' if not index else 'Helvetica', 12)
        pdf.drawString(50, y, row[0])
        for i, value in enumerate(row[1:]):
            pdf.drawRightString(310 + i*140, y, value)
    pdf.setFont('Helvetica', 10)
    for i, note in enumerate(notes):
        pdf.drawString(40, 257 - i * 25, note)
    pdf.save()


def measure(a):
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    traces, warmups, plans, fps, peaks = [], [], [], [], []
    with out.with_suffix('.jsonl').open('w') as log:
        for i in range(a.repeats):
            start = time.monotonic()
            rows = run('pipeline', a.samples + 10)
            fps.append(len(rows) / (time.monotonic() - start))
            if len(rows) != a.samples + 10 or any(
                    r['sample'] != j or r['detected'] != bool(j % 2) for j, r in enumerate(rows)):
                raise RuntimeError('Lost, reordered or incorrect frame')
            for j, row in enumerate(rows):
                print(json.dumps(dict(row, repeat=i, warmup=j<10)), file=log)
            warmups.extend(r['total_us'] for r in rows[:10])
            traces.extend(rows[10:])
            peaks.append(distribution(r['total_us'] for r in rows[10:])['p99'])
            plans.append(run('partition', a.samples)[0])
    fault = run('fault')[0]
    if not fault['recovered']:
        raise RuntimeError('Recovery failed')
    energy = [r['energy_mj'] for r in traces if r['energy_mj'] is not None]
    single = statistics.median(p['single_p99_us'] for p in plans)
    split = statistics.median(p['split_p99_us'] for p in plans)
    spread = (max(peaks) - min(peaks)) / statistics.median(peaks)
    report = dict(schema=1, utc=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
                  revision=subprocess.check_output(['git', 'describe', '--always', '--dirty'], text=True).strip(),
                  binary_sha256=hashlib.sha256(Path(AGENT).read_bytes()).hexdigest(),
                  host=run('probe')[0], arch=platform.machine(), kernel=platform.release(),
                  model=hashlib.sha256(Path(os.getenv('EF_MODELS', 'models'), 'zone.onnx').read_bytes()).hexdigest(),
                  power_mode=a.power_mode, ambient_c=a.ambient_c, samples=a.samples, repeats=a.repeats,
                  pipeline={s: distribution(r[s] for r in traces) for s in STAGES},
                  warmup_us=distribution(warmups), recovery_ms=fault['recovery_us']/1000,
                  fps=statistics.median(fps), rss_kib=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
                  energy_mj=statistics.mean(energy) if energy else None,
                  plans=plans, single=single, split=split, plan='split' if split < single else 'single',
                  peaks=peaks, spread=spread, failures=[])
    failures = report['failures']
    report['checks'] = [name for name, active in [('timing targets', a.strict),
                         ('repeat spread', a.max_spread is not None), ('baseline', a.baseline)] if active]
    if a.max_spread is not None and spread > a.max_spread:
        failures.append('repeat variance')
    if a.baseline:
        baseline = json.loads(Path(a.baseline).read_text())
        if any(report[k] != baseline[k] for k in ('schema','arch','model','power_mode','samples','repeats')):
            raise ValueError('Incompatible profile')
        if statistics.median(peaks) > statistics.median(baseline['peaks']) * (1+a.tolerance):
            failures.append('p99 regression')
    if a.strict:
        for key, limit in [('handoff_us', 200), ('scheduler_us', 500), ('total_us', 100000)]:
            if report['pipeline'][key]['p99'] > limit:
                failures.append(key)
        if report['fps'] < 30 or report['recovery_ms'] > 1000:
            failures.append('throughput or recovery')
    out.with_suffix('.json').write_text(json.dumps(report, indent=2))
    render(report, out)
    print(json.dumps(report, indent=2))
    return bool(failures)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--samples', type=int, default=300)
    p.add_argument('--repeats', type=int, default=3)
    p.add_argument('--power-mode', default='unspecified')
    p.add_argument('--ambient-c', type=float)
    p.add_argument('--baseline')
    p.add_argument('--tolerance', type=float, default=.15)
    p.add_argument('--max-spread', type=float)
    p.add_argument('--out', default='build/results/host')
    p.add_argument('--strict', action='store_true')
    args = p.parse_args()
    if args.samples < 1 or args.repeats < 1 or args.tolerance < 0:
        p.error('Require positive sizes and nonnegative tolerance')
    raise SystemExit(measure(args))
