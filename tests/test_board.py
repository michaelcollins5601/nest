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
