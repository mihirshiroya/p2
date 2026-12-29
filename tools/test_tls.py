import hashlib
import json
import os
import ssl
import sys
import urllib.request
from pathlib import Path

import grpc
from uplink import api, collect, connect

headers = {'Content-Type': 'application/json'}


def call(route, data=None):
    body = json.dumps(data).encode() if data else None
    req = urllib.request.Request('http://127.0.0.1:18090/api/v1' + route, body, headers)
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.load(r)


def smoke(folder):
    headers['Authorization'] = 'Bearer ' + call('/auth', dict(username='admin', password=os.environ['EF_ADMIN_PASSWORD']))['token']
    call('/devices', dict(id='host', name='Test CPU', board='Linux'))
    for name in ('device', 'rotated'):
        pem = (folder / (name + '.pem')).read_text()
        fingerprint = hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()
        if name == 'rotated':
            for ext in ('.key', '.pem'):
                (folder / ('rotated'+ext)).replace(folder / ('device'+ext))
        with connect('localhost:19090', folder) as channel:
            stub = api.IngestStub(channel)
            call('/devices/host/certificate', {'sha256': fingerprint})
            batch = [collect('host', 'build/edge/edge-agent') for _ in range(2)]
            assert len(list(stub.Stream(iter(batch), timeout=10))) == 2
            assert call('/devices')[0]['online']
            call('/devices/host/certificate', {'sha256': 'revoked'})
            try:
                list(stub.Stream(iter(batch), timeout=5))
            except grpc.RpcError as e:
                assert e.code() == grpc.StatusCode.PERMISSION_DENIED, e
            else:
                raise AssertionError('Revoked device accepted')
    assert len(call('/metrics?device=host')) == 4
    print('PASS: mTLS, CPU metrics, rotation, revocation')


if __name__ == '__main__':
    smoke(Path(sys.argv[1]))
