from datetime import date
from unittest import TestCase

from fastapi import HTTPException
from pydantic import ValidationError

from backend.queries import Rule, run, validate
from tests.support import Workspace


def item(uid, parent=None, **values):
    return dict(id=uid, name=uid, parent_id=parent, trashed_at=None, values=values)


def field(fid, owner, kind, role=None, **options):
    return dict(id=fid, label='Date' if kind == 'date' else fid, owner_id=owner,
                kind=kind, role=role, archived=False,
                options=[dict(id=k, is_done=v, archived=False) for k, v in options.items()])


class Queries(TestCase):
    sunday = date(2026, 12, 27)

    def setUp(self):
        self.fields = [
            field('due', 'course', 'date', 'due'),
            field('exam', 'course', 'date'),
            field('target', 'work', 'date', 'due'),
            field('status', 'work', 'status', waiting=False, done=True),
            field('priority', 'work', 'select', urgent=False, low=False),
        ]
        self.items = [
            item('school'), item('course', 'school'), item('work'),
            item('Before', 'course', due='2026-12-26'),
            item('Start', 'course', due='2026-12-27', exam='2027-01-01'),
            item('Another', 'course', exam='2026-12-27'),
            item('End', 'work', target='2027-01-02', priority='urgent', status='waiting'),
            item('After', 'work', target='2027-01-03'),
            item('Undated', 'work', priority='urgent'),
            item('Finished', 'work', target='2026-12-27', status='done'),
        ]
        self.snapshot = dict(fields=self.fields, items=self.items)

    def ids(self, preset='week', today=None, **kwargs):
        results = run(self.snapshot, Rule(preset=preset, **kwargs), today or self.sunday)
        return [row['id'] for row in results]

    def test_local_week_boundaries_midnight_and_custom_week(self):
        self.assertEqual(self.ids(), ['Start', 'End'])
        self.assertEqual(self.ids(today=date(2027, 1, 2)), ['Start', 'End'])
        self.assertEqual(self.ids(today=date(2027, 1, 3)), ['After'])
        self.assertEqual(self.ids(week_start=1), ['Before', 'Start'])
        self.assertEqual(self.ids('today'), ['Start'])
        self.assertEqual(self.ids('today', date(2026, 12, 28)), [])

    def test_mapping_scope_and_duplicates(self):
        self.assertEqual(self.ids(scope='school'), ['Start'])
        self.assertEqual(self.ids(scope='Start'), [])
        self.assertEqual(self.ids(field_ids=['exam']), ['Another', 'Start'])
        results = run(self.snapshot, Rule(preset='week', field_ids=['due', 'exam']), self.sunday)
        self.assertEqual(results, [dict(id=n, date='2026-12-27') for n in ['Another', 'Start']])
        self.assertEqual(self.ids(sort='name'), ['End', 'Start'])

    def test_live_change_trashed_ancestor_and_historical_cells(self):
        self.items[6]['values']['target'] = '2027-01-04'
        self.assertEqual(self.ids(), ['Start'])
        self.items[0]['trashed_at'] = '2026-12-30'
        self.assertEqual(self.ids(scope='course'), [])
        self.assertEqual(self.ids(), [])
        self.items[4]['parent_id'] = 'work'
        self.assertEqual(self.ids(field_ids=['due']), [])

    def test_done_rule_and_archive(self):
        self.assertEqual(self.ids(hide_done=False), ['Finished', 'Start', 'End'])
        self.fields.append(field('completed', 'work', 'checkbox', 'completion'))
        self.items[6]['values']['completed'] = True
        self.assertEqual(self.ids(), ['Finished', 'Start'])
        self.fields[-1]['archived'] = True
        self.assertEqual(self.ids(), ['Start', 'End'])
        self.fields[0]['archived'] = True
        self.assertEqual(self.ids(field_ids=['due']), [])

    def test_options_and_undated_last(self):
        self.assertEqual(self.ids('urgent', field_ids=['priority'], option_ids=['urgent']),
                         ['End', 'Undated'])
        waiting = dict(field_ids=['status'], option_ids=['waiting'])
        self.assertEqual(self.ids('waiting', **waiting), ['End'])
        self.fields[3]['options'][0]['archived'] = True
        self.assertEqual(self.ids('waiting', **waiting), [])

    def test_invalid_configurations(self):
        for bad in [dict(week_start=7), dict(week_start=True), dict(hide_done='yes'),
                    dict(extra='bad'), dict(sort='bad'), dict(group='item')]:
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                Rule(preset='week', **bad)
        for rule in [Rule(preset='today', scope='unknown'), Rule(preset='week', field_ids=['missing']),
                     Rule(preset='today', field_ids=['priority']), Rule(preset='week', option_ids=['urgent']),
                     Rule(preset='urgent', field_ids=['status'], option_ids=['low'])]:
            with self.subTest(rule=rule), self.assertRaises(HTTPException) as err:
                validate(self.snapshot, rule)
            self.assertEqual(err.exception.status_code, 422)




class SavedViews(Workspace):
    def test_choice_mapping_scope_and_saved_view_history(self):
        work = self.add('Work')
        task = self.add('Task', work)
        self.write('/fields', owner_id=work, label='Labels', kind='multi',
                   options=[dict(label='High'), dict(label='Urgent')])
        f = self.state['fields'][-1]
        choices = [o['id'] for o in f['options']]
        self.value(task, f['id'], choices)
        rule = dict(preset='urgent', scope=work, field_ids=[f['id']], option_ids=choices)
        response = self.client.post('/api/query', json=rule)
        self.assertEqual(response.json(), dict(revision=self.state['revision'],
                                               matches=[dict(id=task, date=None)]))
        self.write('/smart', name='Urgent', rule=rule)
        key = '/smart/' + self.state['smart_views'][0]['id']
        self.write(key, method='PUT', name='Invalid', rule={**rule, 'scope': 'missing'}, status=422)
        self.write(key, method='PUT', name='Priority', rule=rule)
        self.restart()
        self.assertEqual(self.state['smart_views'][0]['name'], 'Priority')
        self.write(key, method='DELETE')
        self.assertFalse(self.state['smart_views'])
        self.write('/undo')
        self.assertEqual(self.state['smart_views'][0]['rule']['option_ids'], choices)
        self.write('/redo')
        self.assertFalse(self.state['smart_views'])
