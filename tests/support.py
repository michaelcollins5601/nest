import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app import create_app


class Workspace(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'nest.db'
        self.restart()

    def restart(self):
        self.client = TestClient(create_app(self.db), base_url='http://localhost:8000')
        self.addCleanup(self.client.close)
        self.state = self.client.get('/api/state').json()

    def write(self, path, *, method='POST', status=200, **payload):
        res = self.client.request(method, '/api' + path, json=payload,
                                  headers={'If-Match': str(self.state['revision'])})
        self.assertEqual(res.status_code, status, res.text)
        if status == 200:
            self.assertEqual(res.json()['revision'], self.state['revision'] + 1)
            self.state = res.json()
        else:
            self.assertIsInstance(res.json()['detail'], str)
            self.assertEqual(self.state, self.client.get('/api/state').json())

    def add(self, name='Test', parent=None, **kwargs):
        uid = str(uuid4())
        self.write('/items', name=name, id=uid, parent_id=parent, **kwargs)
        return uid

    def item(self, uid):
        return next(i for i in self.state['items'] if i['id'] == uid)

    def value(self, uid, field, val, status=200):
        self.write(f'/items/{uid}/values/{field}', method='PUT', value=val, status=status)
