from tests.support import Workspace

class Search(Workspace):
    def test_details_and_search(self):
        a,b=self.add("University"),self.add("Work")
        x=self.add("Draft",a)
        self.add("תרגול xv6",b)
        self.write(f'/items/{x}',method='PATCH',name="תרגול xv6",note="בדיקה",icon="💡")
        def search():
            return self.client.get('/api/search',params={'q':'תרגול XV6'}).json()['results']
        self.assertEqual({tuple(i['path']) for i in search()},{('Work','תרגול xv6'),('University','תרגול xv6')})
        self.write(f'/items/{a}/trash')
        self.assertEqual(len(search()),1)
        self.write('/undo')
        self.assertEqual(self.item(x)['note'],'בדיקה')
        self.write('/undo')
        self.assertEqual(self.item(x)['name'],'Draft')
        self.assertEqual(self.item(x)['icon'],'')

    def test_safe_restore(self):
        name = self.add('before')
        payload = self.client.get('/api/export').json()
        self.write(f'/items/{name}', method='PATCH', name='after')
        self.write('/import', data=payload, status=422)
        self.write('/import', data={'format':'bad'}, confirm=True, status=422)
        self.write('/import', data=payload, confirm=True)
        self.assertEqual(self.item(name)['name'],'before')
        from backend import db
        with db.transaction(next(self.db.parent.glob('*.before-import-*.bak'))) as conn:
            self.assertEqual(db.snapshot(conn)['items'][0]['name'],'after')

    def test_content_matches_are_ranked_scoped_and_previewed(self):
        parent = self.add('Class')
        note, text = self.add('Notes', parent), self.add('Source', parent)
        title = self.add('Straße', parent)
        self.write('/fields', owner_id=parent, label='Details', kind='text')
        field = self.state['fields'][-1]['id']
        for uid in (note, text, title):
            self.value(uid, field, 'תוכן Straße')
        self.write(f'/items/{note}', method='PATCH', note='ß' * 150 + ' Straße ' + 'x' * 150)

        def results():
            return self.client.get('/api/search', params={'q':'STRASSE'}).json()['results']
        hits = results()
        self.assertEqual([h['id'] for h in hits], [title, note, text])
        self.assertEqual(hits[1]['preview']['match'], 'Straße')
        self.assertLess(len(hits[1]['preview']['before']), 60)
        self.assertEqual(hits[2]['preview']['field'], 'Details')
        self.write(f'/items/{text}/move', parent_id=None, before_id=None)
        self.assertEqual([h['id'] for h in results()], [title, note])
        self.write(f'/items/{text}/move', parent_id=parent, before_id=None)
        self.write('/fields/' + field, method='PATCH', archived=True)
        self.assertEqual([h['id'] for h in results()], [title, note])
        self.write(f'/items/{parent}/trash')
        self.assertEqual(results(), [])
