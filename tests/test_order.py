from tests.support import Workspace


class DisplayOrder(Workspace):
    def test_columns_and_lanes_are_independent_and_reversible(self):
        course = self.add()
        task = self.add(parent=course)
        self.write('/fields', owner_id=course, kind='number', label='Credits')
        credits = self.state['fields'][0]['id']
        self.value(task, credits, 6)
        self.write('/fields', owner_id=course, kind='status', label='Status',
                   options=[dict(label='To do'), dict(label='In progress'), dict(label='Done', is_done=True)])
        self.write('/views/' + course, method='PUT', kind='board')
        status = self.state['fields'][1]
        start, middle, done = [o['id'] for o in status['options']]
        self.value(task, status['id'], done)
        self.write('/fields/order', owner_id=course, ids=[status['id'], 'name', credits])
        self.write('/board/order', field_id=status['id'], ids=[done, start, 'unassigned', middle])
        self.restart()
        self.assertEqual([f['id'] for f in self.state['fields']], [status['id'], credits])
        self.assertEqual([f['display_position'] for f in self.state['fields']], [-1, 1])
        options = self.state['fields'][0]['options']
        self.assertEqual([o['id'] for o in options], [start, middle, done])
        self.assertEqual([o['display_position'] for o in options], [-1, 1, -2])
        self.assertTrue(options[2]['is_done'])
        self.assertEqual(self.item(task)['values'], {credits: 6, status['id']: done})
        data = self.client.get('/api/export').json()
        self.write('/undo')
        self.assertEqual(self.state['fields'][0]['options'], status['options'])
        self.write('/undo')
        self.assertEqual(self.state['fields'][0]['id'], credits)
        self.write('/redo')
        self.write('/redo')
        self.assertEqual(self.client.get('/api/export').json(), data)
        self.write('/import', data=data, confirm=True)
        self.assertEqual(self.client.get('/api/export').json(), data)

    def test_scope_archiving_and_invalid_permutations(self):
        other = self.add()
        self.write('/fields', kind='number', label='A')
        self.write('/fields', kind='date', label='B')
        self.write('/fields', kind='text', owner_id=other, label='C')
        a, b, c = [f['id'] for f in self.state['fields']]
        for ids in (['name', a, c], ['name', a, a], [a, b], ['name', a], ['name', b, a, a]):
            self.write('/fields/order', owner_id=None, ids=ids, status=422)
        self.write('/board/order', field_id=a, ids=['unassigned'], status=422)
        self.write('/fields/' + b, method='PATCH', archived=True)
        self.write('/fields/order', owner_id=None, ids=['name', b, a], status=422)
        self.write('/fields/order', owner_id=None, ids=[a, 'name'])
        self.write('/fields/' + b, method='PATCH', archived=False)
        self.write('/fields', kind='text', label='New')
        self.assertEqual([f['label'] for f in self.state['fields'] if not f['owner_id']], ['A', 'B', 'New'])
        self.assertIsNone(next(f for f in self.state['fields'] if f['id'] == c).get('display_position'))
        self.write('/fields', owner_id=None, kind='status', label='Status',
                   options=[dict(label='To do'), dict(label='In progress'), dict(label='Done', is_done=True)])
        self.write('/views/root', method='PUT', kind='board')
        status = self.state['fields'][-1]
        self.write('/board/order', field_id=status['id'], ids=['unassigned', a], status=422)
