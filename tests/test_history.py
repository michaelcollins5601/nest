import sqlite3
from contextlib import closing

from tests.support import Workspace


class History(Workspace):
    def content(self):
        return {k: self.state[k] for k in ('items', 'fields', 'views')}

    def test_branch_move_and_trash_survive_restart(self):
        self.assertFalse(self.state['can_undo'])
        self.write('/undo', status=409)
        a = self.add('root')
        b = self.add('child', parent=a)
        self.add('leaf', parent=b)
        self.add('sibling', parent=a)
        d = self.add('next')
        initial = self.content()
        self.write(f'/items/{b}/move', parent_id=None, before_id=d)
        moved = self.content()
        self.write(f'/items/{b}/trash')
        trashed = self.content()
        self.write('/undo')
        self.assertEqual(self.content(), moved)
        self.restart()
        self.write('/undo')
        self.assertEqual(self.content(), initial)
        self.write('/redo')
        self.assertEqual(self.content(), moved)
        self.write('/redo')
        self.assertEqual(self.content(), trashed)
        self.assertFalse(self.state['can_redo'])

    def test_roundtrip_view_field_options_and_drop(self):
        states = [self.content()]
        uid = self.add('A')
        states.append(self.content())
        self.add('B')
        states.append(self.content())
        self.write('/fields', kind='status', label='Progress',
                   options=[{'label': 'New'}, {'label': 'Started'}])
        states.append(self.content())
        field = self.state['fields'][0]
        a, b = field['options']
        self.write('/views/root', method='PUT', kind='board')
        states.append(self.content())
        self.write('/board/drop', item_id=uid, field_id=field['id'],
                   option_id=b['id'], before_id=None)
        states.append(self.content())
        self.write('/fields/' + field['id'], method='PATCH', label='Stage',
                   options=[dict(b, label='Ready'), a, {'label': 'Done', 'is_done': True}])
        states.append(self.content())
        for state in reversed(states[:-1]):
            self.write('/undo')
            self.assertEqual(self.content(), state)
        self.assertFalse(self.state['can_undo'])
        for state in states[1:]:
            self.write('/redo')
            self.assertEqual(self.content(), state)
        self.assertFalse(self.state['can_redo'])

    def test_stale_history_and_divergent_edit(self):
        uid = self.add('A')
        old = self.state['revision']
        self.add('B')
        response = self.client.post('/api/undo', json={}, headers={'If-Match': str(old)})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.client.get('/api/state').json(), self.state)
        self.write('/undo')
        self.write(f'/items/{uid}/move', parent_id=uid, status=422)
        self.assertTrue(self.state['can_redo'])
        self.add('C')
        self.assertFalse(self.state['can_redo'])
        self.write('/redo', status=409)

    def test_only_changed_rows_are_persisted(self):
        self.add('unrelated text')
        uid = self.add('before')
        self.write('/items/' + uid, name='after', method='PATCH')
        with closing(sqlite3.connect(self.db)) as conn:
            delta, = conn.execute('SELECT delta FROM history ORDER BY id DESC LIMIT 1').fetchone()
        self.assertNotIn('unrelated text', delta)
        self.assertIn('before', delta)
        self.assertIn('after', delta)
