import base64
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from slots import ROOT, FIELDS, Slots


class Update(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)
        self.key = Ed25519PrivateKey.generate()
        self.store = Slots(tmp.name, self, self.key.public_key())
        self.device = 'pi-02'
        self.blob = (ROOT / 'models/zone.onnx').read_bytes()
        self.requests = []

    def command(self, version, action='install'):
        c = dict(id=f'id-{version}', type=action, modelId='model', name='zone', processor='CPU',
                 version=version, sha256=hashlib.sha256(self.blob).hexdigest())
        signed = '\n'.join([str(c[k]) for k in FIELDS] + [self.device])
        c['signature'] = base64.b64encode(self.key.sign(signed.encode())).decode()
        return c

    def request(self, url, **headers):
        self.requests.append(headers)
        offset = int(headers.get('Range', 'bytes=0-')[6:-1])
        response = io.BytesIO(self.blob[offset:])
        response.status = 206 if offset else 200
        response.headers = {'Content-Range': f'bytes {offset}-{len(self.blob)-1}/{len(self.blob)}'}
        return response

    def state(self):
        return json.loads(next(self.path.rglob('state.json')).read_text())

    def test_verify_before_fetch(self):
        cmd = self.command(1)
        self.assertFalse(self.store.apply('other', cmd)['healthy'])
        self.assertFalse(self.store.apply(self.device, cmd | {'version': 10})['healthy'])
        self.assertEqual(self.requests, [])
        self.blob += b'tampered'
        self.assertFalse(self.store.apply(self.device, cmd)['healthy'])

    def test_resume_rollback_and_replay(self):
        part = self.path / self.device / hashlib.sha256(b'zone').hexdigest() / 'A/model.part'
        part.parent.mkdir(parents=True)
        part.write_bytes(self.blob[:30])
        for version in (1, 1, 2):
            self.assertTrue(self.store.apply(self.device, self.command(version))['healthy'])
        self.assertEqual(self.requests, [{'Range': 'bytes=30-'}, {}])
        self.assertEqual(self.state()['active']['slot'], 'B')
        self.assertTrue(self.store.apply(self.device, self.command(2, 'rollback'))['healthy'])
        self.assertEqual(self.state()['active']['slot'], 'A')
        self.assertFalse(self.store.apply(self.device, self.command(2))['healthy'])

    def test_broken_canary(self):
        self.assertTrue(self.store.apply(self.device, self.command(1))['healthy'])
        self.blob = b'invalid onnx'
        self.assertFalse(self.store.apply(self.device, self.command(2))['healthy'])
        self.assertEqual(self.state()['active']['slot'], 'A')
