from contextlib import closing
import json
from pathlib import Path
from uuid import uuid4

from backend import db
from tests.support import Workspace


class Relations(Workspace):
    def field(self, kind, owner=None, **kwargs):
        self.write('/fields', label='Field', kind=kind, owner_id=owner, **kwargs)
        return self.state['fields'][-1]['id']

    def test_urls(self):
        a = self.add()
        field = self.field('url')
        for value in ('https://example.org/path?search=1', 'http://127.0.0.1:8786/'):
            self.value(a, field, value)
        for value in ('about:blank', 'mailto:user@example.org', 'javascript:alert(1)',
                      'https://', '//example.org', 'https://bad url', 'http://[', 'https://x:bad'):
            self.value(a, field, value, 422)

    def test_multi(self):
        a = self.add()
        field = self.field('multi', options=[dict(label='First'), dict(label='Second')])
        one, two = self.state['fields'][-1]['options']
        selected = [two['id'], one['id']]
        self.write(f'/items/{a}', method='PATCH', values={field: selected})
        self.assertEqual(self.item(a)['values'][field], selected)
        self.value(a, field, [one['id'], one['id']], 422)
        self.value(a, field, ['missing'], 422)
        self.write(f'/fields/{field}', method='PATCH', options=[dict(one, archived=True), two])
        self.value(a, field, [])
        self.assertNotIn(field, self.item(a)['values'])
        self.value(a, field, selected, 422)
        self.write('/undo')
        self.assertEqual(self.item(a)['values'][field], selected)

    def test_relations(self):
        a, b, c = self.add('A'), self.add('B'), self.add('C')
        field = self.field('relation')
        self.value(a, field, [c, b])
        self.value(b, field, [a])
        self.assertIsNone(self.item(a)['parent_id'])
        self.assertEqual(self.item(a)['values'][field], [c, b])
        self.value(a, field, [a], 422)
        self.value(a, field, [b, b], 422)
        self.value(a, field, ['bad'], 422)
        self.write(f'/items/{b}/trash')
        self.value(c, field, [b], 422)
        self.value(a, field, [b])
        self.write('/undo')
        self.assertEqual(self.item(a)['values'][field], [c, b])
        self.write('/redo')
        self.assertEqual(self.item(a)['values'][field], [b])
        payload = self.client.get('/api/export').json()
        self.write('/import', data=payload, confirm=True)
        self.write(f'/items/{b}/restore')
        self.assertEqual(self.item(b)['values'][field], [a])
        self.assertEqual(self.item(a)['values'][field], [b])

    def test_progress(self):
        parent = self.add('Course')
        box = self.field('checkbox', parent, role='completion')
        self.assertNotIn('progress', self.item(parent))
        child = self.add(parent=parent)
        second = self.add(parent=parent)
        self.value(child, box, True)
        self.assertEqual(self.item(parent)['progress'], {'done': 1, 'total': 2})
        self.write(f'/items/{second}/trash')
        self.assertEqual(self.item(parent)['progress'], {'done': 1, 'total': 1})
        status = self.field('status', parent, options=[dict(label='Done', is_done=True)])
        self.write(f'/fields/{status}', method='PATCH', role='completion')
        self.assertIsNone(self.state['fields'][0]['role'])
        self.assertEqual(self.item(parent)['progress']['done'], 0)
        self.value(child, status, self.state['fields'][-1]['options'][0]['id'])
        exported = self.client.get('/api/export').json()
        self.write('/import', confirm=True, data=exported)
        self.assertEqual(self.item(parent)['progress']['done'], 1)
        self.write(f'/fields/{status}', method='PATCH', role=None)
        self.assertNotIn('progress', self.item(parent))
        self.write(f'/fields/{box}', method='PATCH', role='due', status=422)

    def test_change_kind(self):
        item = self.add()
        self.write('/fields', owner_id=None, kind='status', label='Status',
                   options=[dict(label='To do'), dict(label='In progress'), dict(label='Done', is_done=True)])
        self.write('/views/root', method='PUT', kind='board')
        field = self.state['fields'][0]
        fid = field['id']
        option = field['options'][1]
        self.value(item, fid, option['id'])
        self.write(f'/fields/{fid}', method='PATCH', kind='select')
        self.assertEqual(self.state['views']['root'], 'board')
        self.assertEqual(self.item(item)['values'][fid], option['id'])
        self.write('/undo')
        self.assertEqual(self.state['views']['root'], 'board')
        self.write(f'/fields/{fid}', method='PATCH', kind='multi')
        self.assertEqual(self.item(item)['values'][fid], [option['id']])
        self.write(f'/fields/{fid}', method='PATCH', kind='text')
        self.assertEqual(self.item(item)['values'][fid], option['label'])
        self.assertFalse(self.state['fields'][0]['options'])
        self.write(f'/fields/{fid}', method='PATCH', kind='relation', label='new', status=422)
        self.value(item, fid, None)
        self.write(f'/fields/{fid}', method='PATCH', kind='relation')
        self.value(item, fid, [self.add()])
        self.write(f'/fields/{fid}', method='PATCH', kind='text', status=422)

    def test_smart_view_guard(self):
        fid = self.field('status', options=[dict(label='First')])
        self.write('/smart', name='Today', rule=dict(preset='waiting', field_ids=[fid]))
        self.write(f'/fields/{fid}', method='PATCH', kind='text', status=422)
        self.write(f'/fields/{fid}', method='PATCH', kind='select')
        payload = self.client.get('/api/export').json()
        self.write('/import', data=payload, confirm=True)
        self.assertEqual(self.state['smart_views'], payload['smart_views'])

    def test_v4_migration_history_and_export(self):
        self.db = self.db.with_name('legacy.db')
        migrations = sorted(Path(db.__file__).with_name('migrations').glob('*.sql'))
        fid = str(uuid4())
        with closing(db.connect(self.db)) as conn:
            for script in migrations[:4]:
                conn.executescript(script.read_text())
            conn.execute('PRAGMA user_version=4')
            conn.execute("INSERT INTO fields VALUES (?, NULL, 'Date', 'date', 0)", (fid,))
            row = dict(conn.execute('SELECT * FROM fields').fetchone())
            delta = {'fields': [[dict(row, label='Original'), row]]}
            conn.execute('INSERT INTO history(delta) VALUES (?)', (json.dumps(delta),))
        self.restart()
        self.write('/undo')
        self.assertEqual(self.state['fields'][0]['label'], 'Original')
        self.write('/redo')
        self.assertEqual(self.state['fields'][0]['label'], 'Date')
        payload = self.client.get('/api/export').json()
        del payload['smart_views'], payload['fields'][0]['role']
        self.write('/import', data=payload, confirm=True)
        self.assertIsNone(self.state['fields'][0]['role'])
        self.assertEqual(self.state['smart_views'], [])
