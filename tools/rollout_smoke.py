"""Exercise canary release and automatic rollback against an isolated local server."""
import json
import os
from pathlib import Path
import secrets
import tempfile
import time
import urllib.request

from device import Fleet, Rest
from slots import Slots


def call(url, data=None, kind='application/json'):
    if data is not None and not isinstance(data, bytes):
        data = json.dumps(data).encode()
    req = urllib.request.Request(http.url + url, data, headers=headers | {'Content-Type': kind})
    with urllib.request.urlopen(req, timeout=10) as res:
        return json.load(res)


def upload(version, contents):
    sep = secrets.token_hex(16)
    parts = []
    for field, value in dict(name=name, version=version, processor='CPU', accuracy=.95, latency=2, energy=1).items():
        parts.append(f'--{sep}\r\nContent-Disposition: form-data; name="{field}"\r\n\r\n{value}\r\n'.encode())
    parts.append(f'--{sep}\r\nContent-Disposition: form-data; name="file"; filename="sample.onnx"\r\n\r\n'.encode())
    body = b''.join(parts) + contents + f'\r\n--{sep}--\r\n'.encode()
    return call('/models', body, 'multipart/form-data; boundary=' + sep)['id']


http = Rest()
headers = {}
headers['Authorization'] = 'Bearer ' + call('/auth', dict(username='admin', password=os.environ['EF_ADMIN_PASSWORD']))['token']
name = 'zone-' + secrets.token_hex(4)
with tempfile.TemporaryDirectory() as root:
    fleet = Fleet(':memory:', http, Slots(root, http))
    start = time.time_ns() // 1000000
    fleet.tick(start)
    for version, body, expected in ((1, Path('models/zone.onnx').read_bytes(), 'HEALTHY'),
                                    (2, b'broken model', 'ROLLED_BACK')):
        model = upload(version, body)
        deployment = call('/deployments', dict(modelId=model, devices=['jetson-01', 'pi-02']))
        seen = [deployment['status']]
        for _ in range(6):
            start += 10
            fleet.tick(start)
            status = next(d['status'] for d in call('/deployments') if d['id'] == deployment['id'])
            seen.append(status)
            if status == expected:
                break
        print(' -> '.join(seen))
        assert seen[-1] == expected
        states = [json.loads(p.read_text()) for p in Path(root).rglob('state.json')]
        assert len(states) == 2 and all(s['active']['slot']=='A' and s['floor']==1 for s in states)
