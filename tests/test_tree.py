from tests.support import Workspace


class Tree(Workspace):
    def test_reparent_and_cycle(self):
        a = self.add('A')
        b = self.add('B', a)
        c = self.add('C', b)
        d = self.add('D')
        self.write(f'/items/{a}/move', parent_id=c, before_id=None, status=422)
        self.write(f'/items/{b}/move', parent_id=None, before_id=d)
        self.assertEqual(self.item(c)['parent_id'], b)
        self.assertEqual([self.item(i)['position'] for i in (a, b, d)], [0, 1, 2])
        self.write(f'/items/{a}/move', parent_id=None, before_id=c, status=422)
        self.assertEqual(self.client.get(f'/api/items/{c}').json()['breadcrumbs'][0]['id'], b)

    def test_trash_marks_and_recovery(self):
        a = self.add()
        b = self.add(parent=a)
        c = self.add(parent=b)
        self.write(f'/items/{b}/trash')
        self.write(f'/items/{a}/trash')
        self.write(f'/items/{b}/restore', status=422)
        self.write(f'/items/{c}', name='hidden', method='PATCH', status=422)
        self.write(f'/items/{a}/restore')
        self.assertIsNotNone(self.item(b)['trashed_at'])
        self.assertIsNone(self.item(c)['trashed_at'])
        self.write(f'/items/{b}/restore')
        self.assertEqual(self.item(c)['parent_id'], b)
