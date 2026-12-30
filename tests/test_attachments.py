import base64
from contextlib import closing
from copy import deepcopy
from pathlib import Path

from backend import db, backup
from tests.support import Workspace


def file(name, data):
    return dict(name=name, data=base64.b64encode(data).decode())


class Attachments(Workspace):
    def setUp(self):
        super().setUp()
        self.uid = self.add()
        self.path = f'/items/{self.uid}/attachments'
        self.files = [file('תמונה.png', b'\x89PNG\r\n\x1a\nimage'), file('guide.pdf', b'%PDF-1.6')]
        self.write(self.path, files=self.files)
        self.a, self.b = self.item(self.uid)['attachments']

    def test_shift_and_preserve_text(self):
        self.write('/items/' + self.uid, method='PATCH', note='First')
        path = self.path + '/' + self.a['id']
        self.write(path, method='PATCH', text='Second')
        self.write(path, method='PATCH', shift='above')
        self.assertEqual(self.item(self.uid)['note'], '')
        self.assertEqual(self.item(self.uid)['attachments'][0]['text'], 'First\nSecond')
        self.write(path, method='PATCH', shift='below')
        self.assertEqual(self.item(self.uid)['note'], 'First\nSecond')
        self.write(path, method='PATCH', text='Middle')
        self.write(self.path + '/' + self.b['id'], method='PATCH', text='Last')
        self.write(self.path + '/' + self.b['id'], method='DELETE')
        self.assertEqual(self.item(self.uid)['attachments'][0]['text'], 'Middle\nLast')
        self.write(path, method='DELETE')
        self.assertEqual(self.item(self.uid)['note'], 'First\nSecond\nMiddle\nLast')
        self.assertNotIn('attachments', self.item(self.uid))

    def test_upgrade_preserves_legacy_snapshot_and_history(self):
        self.db = self.db.with_name('v7.db')
        migrations = sorted(Path(db.__file__).with_name('migrations').glob('*.sql'))
        with closing(db.connect(self.db)) as conn:
            for script in migrations[:7]:
                conn.executescript(script.read_text())
            conn.execute('PRAGMA user_version=7')
            conn.execute("INSERT INTO items(id,name,position,note) VALUES(?, 'Legacy', 0, 'Notes')", (self.uid,))
            original = backup.export(conn)
        self.restart()
        self.assertEqual(self.client.get('/api/export').json(), original)
        self.write(self.path, files=self.files)
        self.write('/undo')
        self.assertEqual(self.client.get('/api/export').json(), original)
        self.write('/redo')
        self.assertEqual(self.item(self.uid)['attachments'][0]['name'], self.files[0]['name'])
        self.write('/import', data=original, confirm=True)
        self.assertEqual(self.client.get('/api/export').json(), original)

    def test_round_trip(self):
        self.assertNotIn('data', self.a)
        self.assertEqual(self.a['mime'], 'image/png')
        self.assertEqual(self.b['mime'], 'application/pdf')
        path = self.path + '/' + self.a['id']
        self.write(path, method='PATCH', width=70, align='center', display='preview', text='Below')
        self.assertEqual(self.client.get('/api/search?q=below').json()['results'][0]['id'], self.uid)
        self.write(path, method='PATCH', position=1)
        first, last = self.item(self.uid)['attachments']
        self.assertEqual(first['text'], 'Below')
        self.assertEqual((last['id'], last['text'], last['width']), (self.a['id'], '', 70))
        self.write(self.path + '/' + first['id'], method='DELETE')
        self.assertEqual(self.item(self.uid)['note'], 'Below')
        self.write('/undo')
        self.restart()
        self.assertEqual(self.item(self.uid)['attachments'], [first, last])
        self.write('/redo')
        self.write('/undo')
        self.write(f'/items/{self.uid}/trash')
        self.assertEqual(self.client.get('/api'+path).status_code, 422)
        payload = self.client.get('/api/export').json()
        bad = deepcopy(payload)
        bad['items'][0]['attachments'][0]['data'] = 'broken'
        self.write('/import', data=bad, confirm=True, status=422)
        self.write('/import', data=payload, confirm=True)
        self.assertEqual(self.client.get('/api/export').json(), payload)
        self.write(f'/items/{self.uid}/restore')
        res = self.client.get('/api'+path)
        self.assertEqual(res.content, base64.b64decode(self.files[0]['data']))
        self.assertIn('inline', res.headers['content-disposition'])
        self.assertIn('attachment', self.client.get('/api'+path+'?download=true').headers['content-disposition'])

    def test_safety_and_undo(self):
        self.write(self.path, files=[self.files[0],dict(name='bad', data='???')], status=422)
        self.write(self.path, files=[file('../test', b'123')], status=422)
        self.write(self.path, files=[file('test.png', b'<html>')])
        fid = self.item(self.uid)['attachments'][-1]['id']
        path = self.path + '/' + fid
        self.write(path, method='PATCH', position=7, status=422)
        self.write(path, method='PATCH', width=0, status=422)
        res = self.client.get('/api'+path)
        self.assertEqual(res.headers['content-type'], 'application/octet-stream')
        self.assertIn('attachment', res.headers['content-disposition'])
        self.assertEqual(res.headers['x-content-type-options'], 'nosniff')
        self.write('/undo')
        self.assertEqual(self.client.get('/api'+path).status_code, 404)
        self.write('/redo')
        self.assertEqual(self.client.get('/api'+path).content, b'<html>')
        self.write('/undo')
        other = self.add('other')
        self.write(f'/items/{other}/attachments/'+self.a['id'], method='DELETE', status=404)
        with db.transaction(self.db) as conn:
            self.assertEqual(conn.execute('SELECT count(*) FROM file_data').fetchone()[0], 2)
            self.assertFalse(conn.execute('SELECT 1 FROM history WHERE delta LIKE ?',
                                         ('%'+self.files[0]['data']+'%',)).fetchone())

    def test_file_dimensions(self):
        path = self.path + '/' + self.b['id']
        self.write(path, method='PATCH', height=1, status=422)
        self.write(path, method='PATCH', card_width=-2, status=422)
        self.write(self.path + '/' + self.a['id'], method='PATCH', height=300, status=422)
        self.write(path, method='PATCH', height=720, width=85, display='preview', card_width=354)
        self.write('/undo')
        self.assertEqual(self.item(self.uid)['attachments'][1], self.b)
        self.write('/redo')
        saved = self.client.get('/api/export').json()
        self.write('/import', data=saved, confirm=True)
        self.assertEqual(self.item(self.uid)['attachments'][1],
                         dict(self.b, height=720, width=85, display='preview', card_width=354))
        for f in saved['items'][0]['attachments']:
            del f['height'], f['card_width']
        self.write('/import', data=saved, confirm=True)
        self.assertIsNone(self.item(self.uid)['attachments'][1]['height'])

    def test_v8_attachment_history_survives_upgrade(self):
        import json

        self.db = self.db.with_name('v8.db')
        migrations = sorted(Path(db.__file__).with_name('migrations').glob('*.sql'))
        with closing(db.connect(self.db)) as conn:
            for script in migrations[:8]:
                conn.executescript(script.read_text())
            conn.execute('PRAGMA user_version=8')
            conn.execute("INSERT INTO items(id,name,position) VALUES(?, 'Legacy', 0)", (self.uid,))
            conn.execute('INSERT INTO file_data VALUES(?,?)', (self.b['id'], b'%PDF-1.6'))
            conn.execute("""INSERT INTO attachments VALUES(?,?,0,'guide.pdf','application/pdf',
                            8,'preview',60,'start','')""", (self.b['id'], self.uid))
            row = dict(conn.execute('SELECT * FROM attachments').fetchone())
            delta = {'attachments': [[dict(row, width=40), row]]}
            conn.execute('INSERT INTO history(delta) VALUES (?)', (json.dumps(delta),))
        self.restart()
        self.write('/undo')
        self.assertEqual(self.item(self.uid)['attachments'][0]['width'], 40)
        self.write('/redo')
        self.assertEqual(self.item(self.uid)['attachments'][0]['width'], 60)
        self.assertIsNone(self.item(self.uid)['attachments'][0]['height'])
