import json
import unittest
from concurrent.futures import ThreadPoolExecutor

import grpc
import edge_pb2 as pb
import edge_pb2_grpc as api
from device import Fleet, sample


class Stub(api.IngestServicer):
    def Stream(self, requests, context):
        for t in requests:
            yield pb.Control(json=json.dumps({'id': t.id, 'fault': 'heat' if t.queue > 10 else 'normal'}))


class Tests(unittest.TestCase):
    def test_exchange(self):
        server = grpc.server(ThreadPoolExecutor(2))
        api.add_IngestServicer_to_server(Stub(), server)
        port = server.add_insecure_port('127.0.0.1:0')
        server.start()
        self.addCleanup(server.stop, 0)
        with grpc.insecure_channel(f'127.0.0.1:{port}') as channel:
            stream = api.IngestStub(channel).Stream(
                (pb.Telemetry(**sample('pi-02', state, 400)) for state in ('normal', 'load')), timeout=3)
            self.assertEqual([json.loads(c.json)['fault'] for c in stream], ['normal', 'heat'])

    def test_replay(self):
        history = []
        fleet = Fleet(':memory:', self)
        self.send = lambda data: (_ for _ in ()).throw(ConnectionError())
        with self.assertRaises(ConnectionError):
            fleet.tick(1)
        self.send = lambda data: history.append(data['ts']) or {'fault': 'heat'}
        fleet.tick(2)
        self.assertEqual(history, [1]*3 + [2]*3)
        self.assertEqual(fleet.db.execute('SELECT count(*) FROM spool').fetchone()[0], 0)
        self.assertGreater(sample('pi-02', fleet.faults['pi-02'], 3)['temperature'], 90)
