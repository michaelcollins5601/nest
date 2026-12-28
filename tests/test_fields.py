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
