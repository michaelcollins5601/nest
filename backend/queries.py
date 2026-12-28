"""Evaluate saved perspectives on the current workspace without copying items."""
from collections import defaultdict
from datetime import date
from typing import Literal

from fastapi import HTTPException
from pydantic import Field

from .items import Payload


class Rule(Payload):
    preset: Literal['today', 'week', 'urgent', 'waiting']
    scope: str | None = None
    field_ids: list[str] = Field(default_factory=list)
    option_ids: list[str] = Field(default_factory=list)
    auto_due: bool = True
    hide_done: bool = True
    week_start: int = Field(default=0, ge=0, le=6)
    sort: Literal['date', 'name'] = 'date'
    group: Literal['parent', 'none'] = 'parent'

    @property
    def by_date(self):
        return self.preset in ('today', 'week')


def validate(snapshot: dict, rule: Rule):
    """Allow dormant references so trash and archive can be undone."""
    if rule.scope is not None and not any(i['id'] == rule.scope for i in snapshot['items']):
        raise HTTPException(422, 'Unknown scope')
    kinds = {'date'} if rule.by_date else {'status', 'select', 'multi'}
    fields = {f['id']: f for f in snapshot['fields'] if f['kind'] in kinds}
    if not set(rule.field_ids).issubset(fields):
        raise HTTPException(422, 'Unknown or incompatible field')
    options = {o['id'] for fid in rule.field_ids for o in fields[fid]['options']}
    if (rule.by_date and rule.option_ids) or not set(rule.option_ids).issubset(options):
        raise HTTPException(422, 'Unknown or incompatible option')


def _visible(items, scope):
    """Walk from the root first. A scope below a trashed ancestor is invisible."""
    children = defaultdict(list)
    for item in items:
        if not item['trashed_at']:
            children[item['parent_id']].append(item)
    stack = [(None, False)]
    while stack:
        parent, inside = stack.pop()
        inside = inside or parent == scope
        for node in children[parent]:
            if inside:
                yield node
            stack.append((node['id'], inside))


def _completed(fields, values):
    explicit = [f for f in fields if f.get('role') == 'completion']
    for field in explicit or fields:
        value = values.get(field['id'])
        if field['kind'] == 'checkbox' and explicit and value is True:
            return True
        if field['kind'] == 'status' and any(
            o['id'] == value and o['is_done'] and not o['archived'] for o in field['options']
        ):
            return True
    return False


def run(snapshot: dict, rule: Rule, today: date) -> list[dict]:
    validate(snapshot, rule)
    selected = set(rule.field_ids)
    wanted = set(rule.option_ids)
    by_owner = defaultdict(list)
    choices = {}
    for f in snapshot['fields']:
        if f['archived']:
            continue
        by_owner[f['owner_id']].append(f)
        if f['id'] in selected and not rule.by_date:
            choices[f['id']] = {o['id'] for o in f['options'] if not o['archived']} & wanted

    # Work in local calendar days. Python counts Monday as 0, Nest counts Sunday as 0.
    first = today.toordinal()
    if rule.preset == 'week':
        first -= (today.weekday() + 1 - rule.week_start) % 7
    end = first + (7 if rule.preset == 'week' else 1)

    matches = []
    for item in _visible(snapshot['items'], rule.scope):
        fields = by_owner[item['parent_id']]
        values = item['values']
        if rule.hide_done and _completed(fields, values):
            continue
        dates = []
        hit = False
        # Restrict to the current owner so values retained after moving do not match.
        for field in fields:
            key = field['id']
            value = values.get(key)
            if value is None:
                continue
            if key in choices and not choices[key].isdisjoint(value if isinstance(value, list) else [value]):
                hit = True
            if field['kind'] != 'date':
                continue
            mapped = field.get('role') == 'due'
            if rule.by_date and (selected or not rule.auto_due):
                mapped = key in selected
            if mapped and (not rule.by_date or first <= date.fromisoformat(value).toordinal() < end):
                dates.append(value)
        if (rule.by_date and dates) or hit:
            matches.append((min(dates, default=None), item['name'].casefold(), item['id']))

    if rule.sort == 'name':
        matches.sort(key=lambda r: (r[1], r[2]))
    else:
        matches.sort(key=lambda r: (r[0] is None, *r))
    return [{'id': uid, 'date': due} for due, _, uid in matches]
