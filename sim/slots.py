"""Simulator provisioning. Only signed, device-bound, known-safe demo models may activate."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.serialization import load_der_public_key
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

FIELDS = ('id', 'type', 'modelId', 'name', 'version', 'processor', 'sha256')
ROOT = Path(__file__).resolve().parent.parent
MAX_PACKAGE = 100 * 1024 * 1024


def verify(key, command, device):
    if not isinstance(key, Ed25519PublicKey):
        raise ValueError('Require Ed25519')
    fields = [str(command[f]) for f in FIELDS] + [device]
    if any(not re.fullmatch(r'[A-Za-z0-9_.-]{1,128}', item) for item in fields):
        raise ValueError('Invalid command')
    signature = base64.b64decode(command['signature'], validate=True)
    key.verify(signature, '\n'.join(fields).encode())
    if command['type'] not in ('install', 'rollback') or int(command['version']) < 1:
        raise ValueError('Invalid action')


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def fetch(http, cmd, target):
    tmp = target.with_suffix('.part')
    offset = tmp.stat().st_size if tmp.exists() else 0
    if not offset or digest(tmp) != cmd['sha256']:
        headers = {'Range': f'bytes={offset}-'} if offset else {}
        try:
            with http.request('/models/' + cmd['modelId'] + '/artifact', **headers) as r:
                if r.status == 206 and not r.headers.get('Content-Range', '').startswith(f'bytes {offset}-'):
                    raise ValueError('Bad range')
                with tmp.open('ab' if r.status == 206 else 'wb') as stream:
                    while chunk := r.read(65536):
                        if stream.tell() + len(chunk) > MAX_PACKAGE:
                            raise ValueError('Package too large')
                        stream.write(chunk)
        except HTTPError as ex:
            if ex.code == 416:
                tmp.unlink(missing_ok=True)
            raise
    if digest(tmp) != cmd['sha256']:
        tmp.unlink()
        raise ValueError('Package checksum mismatch')
    os.replace(tmp, target)


def health(target):
    # Never execute arbitrary uploads in the dashboard demo. Test the packaged fixture.
    if digest(target) != digest(ROOT / 'models/zone.onnx'):
        return False
    agent = ROOT / 'build/edge/edge-agent'
    if not agent.exists():
        return True  # simulator-only match against the golden fixture
    (target.parent / 'manifest.txt').write_text(f'zone cpu fp32 {target.name} 0.5\n')
    for pixel in (0, 255):
        run = subprocess.run([agent, 'infer', str(pixel)], env={**os.environ, 'EF_MODELS': str(target.parent)},
                             capture_output=True, timeout=5)
        if run.returncode or json.loads(run.stdout)['detected'] != bool(pixel):
            return False
    return True


class Slots:
    def __init__(self, root, http, key=None):
        self.root = Path(root)
        self.http = http
        self.key = key

    def apply(self, device, command):
        result = {'id': command['id'], 'type': command['type'], 'healthy': False}
        try:
            if not self.key:
                encoded = os.getenv('EF_PUBLIC_KEY')
                if not encoded:
                    if os.getenv('EF_DEMO') != '1':
                        raise ValueError('Pin EF_PUBLIC_KEY')
                    with self.http.request('/signing-key') as response:
                        encoded = json.load(response)['publicKey']
                self.key = load_der_public_key(base64.b64decode(encoded, validate=True))
            verify(self.key, command, device)
            result['healthy'] = self.switch(device, command)
        except (InvalidSignature, ValueError, KeyError, subprocess.SubprocessError) as e:
            print('Package rejected:', type(e).__name__, flush=True)
        return result

    def switch(self, device, cmd):
        directory = self.root / device / hashlib.sha256(cmd['name'].encode()).hexdigest()
        directory.mkdir(parents=True, exist_ok=True)
        state = directory / 'state.json'
        data = json.loads(state.read_text()) if state.exists() else dict(active=None, floor=0)
        current = data['active']
        if cmd['type'] == 'rollback':
            if not current or current['id'] != cmd['id']:
                return True  # failed before activation or already restored
            previous = data.get('previous')
            if previous and not health(directory / previous['slot'] / 'model.onnx'):
                return False
            data.update(active=previous, previous=None)
        elif current and current['id'] == cmd['id']:
            return health(directory / current['slot'] / 'model.onnx')
        else:
            if int(cmd['version']) <= data['floor'] or cmd['processor'] != 'CPU':
                return False
            slot = 'B' if current and current['slot'] == 'A' else 'A'
            target = directory / slot / 'model.onnx'
            target.parent.mkdir(exist_ok=True)
            staged = target.with_name('model.staged')
            fetch(self.http, cmd, staged)
            if not health(staged):
                staged.unlink()
                return False
            os.replace(staged, target)
            (target.parent / 'manifest.txt').write_text('zone cpu fp32 model.onnx 0.5\n')
            data.update(active=dict(slot=slot, id=cmd['id']), previous=current, floor=int(cmd['version']))
        tmp = state.with_suffix('.tmp')
        tmp.write_text(json.dumps(data))
        os.replace(tmp, state)
        return True
