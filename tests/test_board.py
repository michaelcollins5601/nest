from tests.support import Workspace


class Board(Workspace):
    def test_atomic_drop(self):
        a = self.add()
        self.write('/fields', label='State', kind='status', owner_id=None,
                   options=[dict(label='Open'), dict(label='Closed', is_done=True)])
        field = self.state['fields'][0]
        t = field['id']
        op, done = [opt['id'] for opt in field['options']]
        self.write('/views/root', kind='board', method='PUT')
        self.assertEqual(self.item(a)['values'], {})
        b = self.add(field_id=t, option_id=done)
        c = self.add(field_id=t, option_id=op)
        self.assertEqual(self.item(b)['values'][t], done)
        self.write('/board/drop', item_id=a, field_id=t, option_id=op, before_id=c)
        self.assertEqual([self.item(i)['position'] for i in (b, a, c)], [0, 1, 2])
        self.assertEqual(self.item(a)['values'][t], op)
        self.write('/board/drop', item_id=c, field_id=t, option_id=done, before_id='bad', status=422)
        self.write('/board/drop', item_id=c, field_id=t, option_id=op, before_id=a)
        self.assertEqual([self.item(i)['position'] for i in (b, c, a)], [0, 1, 2])
        self.write('/board/drop', item_id=c, field_id=t, option_id=None, before_id=None)
        self.assertEqual(self.item(c)['values'], {})
        self.write('/items', name='bad', field_id=t, option_id='missing', status=422)

    def test_layout_does_not_create_a_field_or_change_items(self):
        uid = self.add()
        before = self.item(uid)
        self.write('/views/root', kind='board', lang='he', method='PUT')
        self.assertEqual(self.state['fields'], [])
        self.assertEqual(self.item(uid), before)
        self.assertEqual(self.state['views']['root'], 'board')

    def test_typed_group_creation_drop_and_rollback(self):
        other = self.add()
        nested = self.add(parent=other)
        for kind, value, target in [('number', 0, 2), ('checkbox', False, True),
                                    ('url', 'https://example.org/a', 'https://example.org/b'),
                                    ('text', 'A', 'B'), ('date', '2026-12-29', '2027-01-02')]:
            self.write('/fields', kind=kind, label=kind)
            fid = self.state['fields'][-1]['id']
            uid = self.add(field_id=fid, option_id=value)
            self.assertIs(type(self.item(uid)['values'][fid]), type(value))
            self.assertEqual(self.item(uid)['values'][fid], value)
            drop = dict(item_id=uid, field_id=fid, option_id=target)
            self.write('/board/drop', **drop, before_id=nested, status=422)
            self.write('/board/drop', **drop, before_id=other)
            self.assertEqual(self.item(uid)['values'][fid], target)
            self.assertIsNone(self.item(uid)['parent_id'])
            self.write('/undo')
            self.assertEqual(self.item(uid)['values'][fid], value)
            self.write('/items', field_id=fid, option_id=value, parent_id=other,
                       name='Wrong collection', status=422)

    def test_group_drop_replaces_the_full_selection_and_preserves_validation(self):
        a, b = self.add('A'), self.add('B')
        for kind in ('relation', 'multi'):
            options = [dict(label='A'), dict(label='B')] if kind == 'multi' else []
            self.write('/fields', label=kind, kind=kind, options=options)
            field = self.state['fields'][-1]
            fid = field['id']
            ids = [o['id'] for o in field['options']] if options else [a, b]
            uid = self.add(field_id=fid, option_id=ids)
            self.assertEqual(self.item(uid)['values'][fid], ids)
            drop = dict(item_id=uid, field_id=fid, before_id=None)
            self.write('/board/drop', **drop, option_id=ids[1:])
            self.assertEqual(self.item(uid)['values'][fid], ids[1:])
            self.write('/board/drop', **drop, option_id=[uid], status=422)
            self.assertEqual(self.item(uid)['values'][fid], ids[1:])
            self.write('/board/drop', **drop, option_id=None)
            self.assertNotIn(fid, self.item(uid)['values'])

    def test_select_lane_order_and_drop(self):
        self.write('/fields', label='Priority', kind='select',
                   options=[dict(label='High'), dict(label='Low')])
        field = self.state['fields'][0]
        high, low = [o['id'] for o in field['options']]
        uid = self.add(field_id=field['id'], option_id=low)
        self.write('/board/order', field_id=field['id'], ids=[low, high, 'unassigned'])
        self.write('/board/drop', item_id=uid, field_id=field['id'], option_id=high, before_id=None)
        self.assertEqual(self.item(uid)['values'][field['id']], high)
        self.assertEqual(self.state['fields'][0]['options'][1]['display_position'], -2)
