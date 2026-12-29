import { useState } from 'react'
import {
  useNest,
  type CellValue,
  type Context,
  type Field,
  type Item,
  type View,
} from '../shared'

export type ListDetails = 'minimal' | 'inline' | 'expanded'
type Layout = {
  details?: ListDetails
  hidden?: string[]
  density?: 'normal' | 'compact' | 'default'
  size?: 'small' | 'normal' | 'large'
  empty?: boolean
}
type Preferences = {
  toolsHidden?: boolean
  group?: string
  sort?: string
  reverse?: boolean
  filter?: { field: string; key: string; kind: Field['kind']; label: string }
  layouts?: Partial<Record<View, Layout>>
}

export type Group = {
  id: string
  label: string
  value: CellValue
  cards: Item[]
  done: boolean
  position: number
}
export const unset = 'unassigned'
export function optionField(field?: Field) {
  return field?.kind === 'select' || field?.kind === 'status'
}

function readPreferences(owner: string): Preferences {
  try {
    const data = JSON.parse(
      localStorage.getItem('nest-collection-' + owner) ?? 'null',
    )
    if (data && typeof data === 'object') return data
    const hidden = JSON.parse(
      localStorage.getItem('nest-gallery-hidden-' + owner) ?? '[]',
    )
    return {
      group: localStorage.getItem('nest.board.' + owner) ?? '',
      layouts: { gallery: { hidden } },
    }
  } catch {
    return {}
  }
}

// The ID drives membership. Labels may be localized, duplicated, or renamed.
function keyFor(field: Field, value: CellValue) {
  if (value == null || value === '' || (Array.isArray(value) && !value.length))
    return unset
  if (optionField(field))
    return field.options.some((o) => o.id === value && !o.archived)
      ? String(value)
      : unset
  return 'v:' + JSON.stringify(Array.isArray(value) ? [...value].sort() : value)
}
function display(ctx: Context, field: Field, value: CellValue) {
  if (value == null) return ctx.t('ללא ערך', 'Unassigned')
  if (typeof value === 'boolean')
    return value ? ctx.t('כן', 'Yes') : ctx.t('לא', 'No')
  if (Array.isArray(value))
    return value
      .map((id) =>
        field.kind === 'relation'
          ? (ctx.paths.get(id) ?? ctx.t('פריט לא זמין', 'Unavailable item'))
          : (field.options.find((o) => o.id === id)?.label ?? id),
      )
      .join(', ')
  if (field.kind === 'date')
    return new Date(value + 'T12:00:00').toLocaleDateString(
      ctx.he ? 'he-IL' : 'en-GB',
    )
  return field.options.find((o) => o.id === value)?.label ?? String(value)
}

function groupsFor(ctx: Context, field: Field | undefined) {
  const { t, items } = ctx
  const choices = new Map<string, Group>()
  function insert(
    value: CellValue,
    id: string,
    label: string,
    done = false,
    position = Infinity,
  ) {
    choices.set(id, { value, id, label, done, position, cards: [] })
  }
  insert(
    null,
    unset,
    field ? t('ללא ערך', 'Unassigned') : t('כל הפריטים', 'All items'),
    false,
    0,
  )
  if (field) {
    if (optionField(field)) {
      for (const o of field.options)
        if (!o.archived)
          insert(o.id, o.id, o.label, o.is_done, o.display_position)
    } else {
      const values =
        field.kind === 'checkbox'
          ? [true, false]
          : items.map((it) => it.values[field.id])
      for (const value of values) {
        const key = keyFor(field, value)
        if (!choices.has(key)) insert(value, key, display(ctx, field, value))
      }
    }
  }
  return choices
}

function sortRows(
  rows: Item[],
  ctx: Context,
  field: Field | undefined,
  reverse: boolean,
) {
  const collator = new Intl.Collator(ctx.he ? 'he' : 'en', {
    numeric: true,
    sensitivity: 'base',
  })
  const keys = new Map(
    rows.map((it) => {
      const value = field ? it.values[field.id] : it.name
      const key = !field
        ? it.name
        : value == null || value === ''
          ? null
          : optionField(field)
            ? field.options.findIndex((o) => o.id === value)
            : typeof value === 'number' || typeof value === 'string'
              ? value
              : display(ctx, field, value)
      return [it, key]
    }),
  )
  rows.sort((a, b) => {
    const x = keys.get(a),
      y = keys.get(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return (
      (reverse ? -1 : 1) *
      (typeof x === 'number' && typeof y === 'number'
        ? x - y
        : collator.compare(String(x), String(y)))
    )
  })
}

// Collection mounts once per owner and stays mounted through layout changes.
export function useCollection(view: View) {
  const ctx = useNest()
  const { fields, items, parent, write } = ctx
  const owner = parent ?? 'root'
  const [prefs, set] = useState(() => readPreferences(owner))
  function update(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }
    set(next)
    localStorage.setItem('nest-collection-' + owner, JSON.stringify(next))
  }
  const layout = prefs.layouts?.[view] ?? {}
  function setLayout(patch: Partial<Layout>) {
    update({ layouts: { ...prefs.layouts, [view]: { ...layout, ...patch } } })
  }
  const hidden = Array.isArray(layout.hidden) ? layout.hidden : []
  const visibleFields = fields.filter((f) => !hidden.includes(f.id))
  const group = fields.find((f) => f.id === prefs.group)
  const sort = fields.find((f) => f.id === prefs.sort)
  const sorted = !!sort || prefs.sort === 'name'
  const filter = fields.find((f) => f.id === prefs.filter?.field)
  const filters = filter ? groupsFor(ctx, filter) : null
  const saved = prefs.filter
  // Keep a filter active if editing the final matching value removes it
  // from the choices derived from the current rows.
  if (
    filter &&
    filters &&
    saved &&
    filter.kind === saved.kind &&
    !optionField(filter) &&
    !filters.has(saved.key)
  ) {
    filters.set(saved.key, {
      id: saved.key,
      label: saved.label,
      value: null,
      cards: [],
      position: Infinity,
      done: false,
    })
  }
  const match = filters?.get(saved?.key ?? '')
  const rows = items.filter(
    (it) =>
      !filter || !match || keyFor(filter, it.values[filter.id]) === match.id,
  )
  if (sorted) sortRows(rows, ctx, sort, !!prefs.reverse)
  const byKey = groupsFor(ctx, group)
  function groupFor(item: Item) {
    return byKey.get(group ? keyFor(group, item.values[group.id]) : unset)!
  }
  for (const row of rows) groupFor(row).cards.push(row)
  const all = Array.from(byKey.values())
  if (view === 'board') all.sort((a, b) => a.position - b.position)
  const showEmpty = layout.empty ?? view === 'board'
  const groups = all.filter(
    (g) => !group || g.cards.length || (showEmpty && g.id !== unset),
  )
  if (!groups.length) groups.push(byKey.get(unset)!)

  async function move(item: Item, target: Group, before: string | null) {
    const from = groupFor(item)
    if (from === target) {
      if (
        sorted ||
        (from.cards[from.cards.indexOf(item) + 1]?.id ?? null) === before
      )
        return null
      return write('/items/' + item.id + '/move', {
        parent_id: parent,
        before_id: before,
      })
    }
    if (!group) return null
    // Sorting owns display order. Changing groups must not rewrite manual order.
    if (sorted)
      return write(
        '/items/' + item.id + '/values/' + group.id,
        { value: target.value },
        'PUT',
      )
    return write('/board/drop', {
      item_id: item.id,
      field_id: group.id,
      option_id: target.value,
      before_id: before,
    })
  }
  function moveGroup(id: string, target: string) {
    const item = items.find((it) => it.id === id)
    const to = byKey.get(target)
    if (item && to && groupFor(item) !== to) void move(item, to, null)
  }
  return {
    prefs,
    update,
    layout,
    setLayout,
    hidden,
    visibleFields,
    group,
    sorted,
    sort,
    filter,
    match,
    view,
    showEmpty,
    rows,
    groups,
    all,
    byKey,
    groupFor,
    move,
    moveGroup,
    filterValues: (field: Field) =>
      field === filter && filters ? filters : groupsFor(ctx, field),
  }
}
export type CollectionModel = ReturnType<typeof useCollection>
