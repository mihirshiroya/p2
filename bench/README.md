# CPU benchmark

After building the edge agent, install `pip install -r bench/requirements.txt`
and run `make bench`. Inspect build/results/host.{json,jsonl,html,pdf}. Each
repeat runs ten warm-up frames then 300 timed frames. The JSONL includes
both with repeat indices. Stage percentiles use nearest rank on pooled timed
frames. Throughput includes startup. The fault run measures a killed worker
on a separate frame. RSS is the child process high-water mark reported by
the OS. Energy is unavailable without the board sensor. Record ambient
temperature and power setting explicitly for lab runs.

```sh
make bench OPTIONS="--out build/baseline --power-mode 15W --ambient-c 22"
make bench OPTIONS="--out build/comparison --power-mode 15W --ambient-c 22 --baseline build/baseline.json --strict --max-spread .15"
```

The baseline check fails when median repeat p99 exceeds the baseline by
more than 15% (override with --tolerance). The spread check uses the range of
repeat p99 divided by the median. These are local screening thresholds.
Run on the same hardware with matched clocks, input and thermals. Shared CI
runs a functional check and retains results, with timing gates opt-in.
Strict mode applies the latency, handoff, throughput and recovery limits to
the host fixture, which excludes the physical camera and relay. Each plan pair
compares outputs before considering a lower p99 for the cut. Treat changing
winners as inconclusive. Do not deploy automatically from these measurements.

During a soak, the supervisor labels each recovery from its actual injection
state. Unscheduled failures appear as timeout_or_exit and never substitute
for a scheduled kill or hang. Every recovery must meet the one-second limit.
The original trial on 6c41b8e stopped after two unplanned timeouts exhausted
both spares before the first injection. Its ordinal fault labels are invalid.
Use the revised runner with the matching binary for new qualification runs.
