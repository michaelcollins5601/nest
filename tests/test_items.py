from tests.support import Workspace


class Items(Workspace):
    def test_capture_and_restart(self):
        self.assertEqual(self.state, dict(revision=0, can_undo=False, can_redo=False, items=[], fields=[], views={}, smart_views=[]))
        self.write('/items', name='   ', status=422)
        self.write('/items', name=' Hebrew שלום ')
        uid = self.state['items'][0]['id']
        other = self.add('Hebrew שלום')
        self.assertNotEqual(uid, other)
        self.assertEqual(self.item(uid)['name'], self.item(other)['name'])
        self.write('/items', name='Duplicate', id=uid, status=409)
        self.write(f'/items/{other}', method='PATCH', name='edited')
        before = self.state
        self.restart()
        self.assertEqual(self.state, before)
        self.assertEqual(self.item(other)['name'], 'edited')
        self.assertEqual(self.item(other)['values'], {})

    def test_conflicting_clients(self):
        self.add()
        for headers, code in [({}, 428), ({'If-Match': '0'}, 409),
                              ({'If-Match': '1', 'Origin': 'http://localhost:9000'}, 403),
                              ({'If-Match': '1', 'Host': 'foreign.invalid'}, 403)]:
            r = self.client.post('/api/items', headers=headers, json={'name': 'Second'})
            self.assertEqual(r.status_code, code)
        self.assertEqual(self.client.get('/api/state').json(), self.state)
