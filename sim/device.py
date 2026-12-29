"""Deterministic synthetic telemetry, with a bounded durable outbox per fleet."""
import json
import http.client
from slots import Slots
import math
import os
import sqlite3
import time
import urllib.error
import urllib.request

BOARDS = {
    'jetson-01': ('Assembly line', 'Jetson Orin Nano', ['CPU', 'GPU']),
    'pi-02': ('Loading bay', 'Pi 5 + Hailo-8', ['CPU', 'NPU']),
    'stm32-03': ('Vibration monitor', 'STM32N6', ['Cortex-M55', 'Neural-ART']),
}


def sample(device, fault, now):
    name, board, chips = BOARDS[device]
    i = list(BOARDS).index(device)
    wave = math.sin(now / 4700 + i * 1.7)
    busy, hot, crash = fault == 'load', fault == 'heat', fault == 'crash'
    latency = [23, 17, 4][i] * (1 + wave / 8) * (5 if busy else 2 if crash else 1)
    reason = {'heat': 'Thermal guard · critical only', 'load': 'Deadline at risk · batch dropped',
              'crash': 'Worker quarantined · CPU fallback'}.get(fault, chips[-1] + ' · accuracy within deadline')
    return dict(id=device, name=name, board=board, processors=chips, ts=now,
                temperature=round((93 if hot else 61 - i * 7) + wave * 2, 1),
                power=round([13, 6, .7][i] * (1 + wave / 8 + busy * .3), 2),
                utilization=99 if busy else round(64 + wave * 12 - i * 10),
                queue=32 if busy else round(3 + wave * 2),
                p50=round(latency, 2), p95=round(latency * 1.28, 2), p99=round(latency * 1.48, 2),
                misses=5 if busy else 0, crashes=3 if crash else 0, decision=reason)


class Rest:
    def __init__(self):
        self.url = os.getenv('EF_SERVER', 'http://127.0.0.1:8090') + '/api/v1'
        self.headers = {'Authorization': 'Bearer ' + os.environ['EF_DEVICE_TOKEN'],
                        'Content-Type': 'application/json'}

    def request(self, route, body=None, **headers):
        req = urllib.request.Request(self.url + route, headers=self.headers | headers,
                                     data=json.dumps(body).encode() if body else None)
        return urllib.request.urlopen(req, timeout=5)

    def send(self, body):
        with self.request('/metrics', body) as r:
            return json.load(r)


class Fleet:
    def __init__(self, path, transport, slots=None):
        self.slots = slots
        self.db = sqlite3.connect(path)
        self.transport = transport
        self.db.execute('CREATE TABLE IF NOT EXISTS spool(data TEXT)')
        self.db.execute('CREATE TABLE IF NOT EXISTS receipts(device TEXT PRIMARY KEY, data TEXT)')
        self.faults = {}
        self.paused = {}

    def tick(self, now):
        with self.db:
            for dev in BOARDS:
                if now >= self.paused.get(dev, 0):
                    data = sample(dev, self.faults.get(dev), now)
                    self.db.execute('INSERT INTO spool VALUES (?)', (json.dumps(data),))
            self.db.execute('DELETE FROM spool WHERE rowid <= (SELECT MAX(rowid)-10800 FROM spool)')
        for row, data in self.db.execute('SELECT rowid,data FROM spool ORDER BY rowid LIMIT 12').fetchall():
            body = json.loads(data)
            dev = body['id']
            pending = self.db.execute('SELECT data FROM receipts WHERE device=?', (dev,)).fetchone()
            if pending:
                body['receipt'] = json.loads(pending[0])
            reply = self.transport.send(body)
            with self.db:
                self.db.execute('DELETE FROM receipts WHERE device=?', (dev,))
                if self.slots and reply.get('commands'):
                    receipt = self.slots.apply(dev, reply['commands'][0])
                    self.db.execute('INSERT INTO receipts VALUES (?,?)', (dev, json.dumps(receipt)))
            self.faults[dev] = reply.get('fault')
            if self.faults[dev] == 'offline':
                self.paused[dev] = now + 20000
            with self.db:
                self.db.execute('DELETE FROM spool WHERE rowid=?', (row,))


if __name__ == '__main__':
    api = Rest()
    fleet = Fleet(os.getenv('EF_OUTBOX', 'telemetry.sqlite'), api, Slots(os.getenv('EF_SLOTS', 'slots'), api))
    while True:
        try:
            fleet.tick(int(time.time() * 1000))
        except (OSError, ValueError, http.client.HTTPException) as error:
            print('Telemetry buffered:', error, flush=True)
        time.sleep(1)
