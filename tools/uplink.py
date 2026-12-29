"""Send CPU inference measurements over an outbound mutually authenticated channel."""
import argparse
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
import time

import grpc
import edge_pb2 as pb
import edge_pb2_grpc as api


def collect(device, agent):
    result = subprocess.check_output([agent, 'bench', '100'], text=True)
    times = sorted(s['total_us'] / 1000 for s in map(json.loads, result.splitlines()) if not s['warmup'])
    if len(times) != 100:
        raise RuntimeError('Incomplete benchmark')
    temp, power = 0., 0.
    if os.getenv('EF_TEMP_PATH'):
        temp = float(Path(os.environ['EF_TEMP_PATH']).read_text()) / 1000
    if os.getenv('EF_POWER_PATH'):
        power = float(Path(os.environ['EF_POWER_PATH']).read_text()) / 1e6
    return pb.Telemetry(id=device, name=platform.node(), board=platform.machine(), processors=['CPU'],
                        temperature=temp, power=power, utilization=min(100, os.getloadavg()[0]*100/os.cpu_count()),
                        p50=times[49], p95=times[94], p99=times[98], ts=time.time_ns()//1000000,
                        decision='CPU · zone benchmark · absent sensors report zero')


def connect(endpoint, credentials):
    root = Path(credentials)
    tls = grpc.ssl_channel_credentials(*[(root / name).read_bytes()
                                          for name in ('ca.pem', 'device.key', 'device.pem')])
    return grpc.secure_channel(endpoint, tls)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('id')
    p.add_argument('endpoint')
    p.add_argument('credentials', type=Path)
    p.add_argument('--agent', default='build/edge/edge-agent')
    p.add_argument('--once', action='store_true')
    args = p.parse_args()
    with connect(args.endpoint, args.credentials) as channel:
        db = sqlite3.connect(args.credentials / 'uplink.sqlite')
        db.execute('CREATE TABLE IF NOT EXISTS queue(payload BLOB)')
        while True:
            measurement = collect(args.id, args.agent)
            with db:
                db.execute('INSERT INTO queue VALUES (?)', (measurement.SerializeToString(),))
                db.execute('DELETE FROM queue WHERE rowid <= (SELECT max(rowid)-3600 FROM queue)')
            batch = db.execute('SELECT rowid,payload FROM queue ORDER BY rowid LIMIT 30').fetchall()
            try:
                stream = api.IngestStub(channel).Stream((pb.Telemetry.FromString(r[1]) for r in batch), timeout=8)
                for item, response in zip(batch, stream, strict=True):
                    control = json.loads(response.json)
                    if control.get('commands'):
                        print('Telemetry-only client. Model command pending.', flush=True)
                    with db:
                        db.execute('DELETE FROM queue WHERE rowid=?', (item[0],))
            except grpc.RpcError as error:
                if args.once:
                    raise
                print('Buffered', error.code(), flush=True)
            if args.once:
                break
            time.sleep(1)


if __name__ == '__main__':
    main()
