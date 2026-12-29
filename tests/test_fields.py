from tests.support import Workspace


class Fields(Workspace):
    def field(self, kind, owner=None, **kwargs):
        self.write('/fields', label='Column', kind=kind, owner_id=owner, **kwargs)
        return self.state['fields'][-1]['id']

    def test_types_and_absence(self):
        uid = self.add()
        for kind, value, wrong in [('text', 'hello', 1), ('number', 0, True),
                                   ('checkbox', False, 0), ('date', '2028-02-29', '2027-02-29')]:
            field = self.field(kind)
            self.value(uid, field, value)
            self.assertEqual(self.item(uid)['values'], {field: value})
            self.value(uid, field, wrong, 422)
            self.value(uid, field, None)
            self.assertEqual(self.item(uid)['values'], {})

    def test_reparent_and_views(self):
        a, b = self.add(), self.add()
        uid = self.add(parent=a)
        x, y = self.field('text', a), self.field('text', b)
        self.value(uid, x, 'kept')
        self.write(f'/items/{uid}/move', parent_id=b)
        self.value(uid, x, 'cannot edit', 422)
        self.value(uid, y, 'separate')
        self.write(f'/items/{uid}/move', parent_id=a)
        for view in ('list', 'table', 'list'):
            self.write(f'/views/{a}', kind=view, method='PUT')
        self.restart()
        self.assertEqual(self.state['views'][a], 'list')
        self.assertEqual(self.item(uid)['values'], {x: 'kept', y: 'separate'})

    def test_options_and_archive(self):
        uid = self.add()
        field = self.field('select', options=[dict(label='a'), dict(label='b')])
        options = self.state['fields'][-1]['options']
        option = options[0]['id']
        self.value(uid, field, option)
        self.write(f'/fields/{field}', method='PATCH', options=[], status=422)
        options = [dict(options[0], label='c', archived=True), options[1]]
        self.write(f'/fields/{field}', method='PATCH', options=options)
        self.assertEqual(self.state['fields'][0]['options'], options)
        self.assertEqual(self.item(uid)['values'][field], option)
        self.value(uid, field, option, 422)
        self.write(f'/fields/{field}', method='PATCH', archived=True)
        self.value(uid, field, None, 422)
        self.write(f'/fields/{field}', method='PATCH', archived=False)
        self.value(uid, field, None)

    def test_empty_archive_requires_confirmation_and_current_revision(self):
        field = self.field('text')
        previous = str(self.state['revision'])
        self.write(f'/fields/{field}', method='PATCH', archived=True)
        for data in ({}, {'confirm': False}, {'confirm': 'true'}):
            self.write('/fields/empty-archive', status=422, **data)
        response = self.client.post('/api/fields/empty-archive', json={'confirm': True},
                                    headers={'If-Match': previous})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.state, self.client.get('/api/state').json())

    def test_empty_archive_preserves_items_and_active_fields_and_supports_undo(self):
        owner = self.add('Course')
        item = self.add('Read', parent=owner)
        active = self.field('number', owner)
        self.value(item, active, 0)
        relation = self.field('relation', owner)
        self.value(item, relation, [owner])
        choice = self.field('status', owner, options=[dict(label='Waiting')])
        option = self.state['fields'][-1]['options'][0]['id']
        self.value(item, choice, option)
        due = self.field('date')
        self.value(owner, due, '2027-01-05')
        self.write('/smart', name='Waiting', rule=dict(preset='waiting', field_ids=[choice],
                                                      option_ids=[option]))
        self.write('/smart', name='Dates', rule=dict(preset='today', field_ids=[due]))
        for fid in (relation, choice, due):
            self.write(f'/fields/{fid}', method='PATCH', archived=True)
        self.write(f'/items/{item}/trash')
        self.write('/fields/empty-archive', confirm=True)
        self.assertEqual([f['id'] for f in self.state['fields']], [active])
        self.assertEqual(self.item(item)['values'], {active: 0})
        self.assertTrue(self.item(item)['trashed_at'])
        self.assertEqual(self.item(owner)['values'], {})
        rules = [v['rule'] for v in self.state['smart_views']]
        self.assertEqual(len(rules), 2)
        for rule in rules:
            self.assertEqual(rule['field_ids'], [])
            self.assertEqual(rule['option_ids'], [])
        self.assertFalse(rules[1]['auto_due'])
        self.restart()
        self.write('/undo')
        self.assertEqual(self.item(item)['values'], {active: 0, relation: [owner], choice: option})
        self.assertEqual(self.state['smart_views'][0]['rule']['option_ids'], [option])
        self.assertEqual(self.item(owner)['values'][due], '2027-01-05')
        self.write('/redo')
        exported = self.client.get('/api/export').json()
        self.write('/import', confirm=True, data=exported)
        self.assertEqual(self.item(item)['values'], {active: 0})
