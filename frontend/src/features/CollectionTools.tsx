import { useState } from 'react'
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Columns3,
  ListFilter,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useNest } from '../shared'
import { useColumns } from './reorder'
import Select from './Select'
import type { CollectionModel } from './collectionModel'

type Panel = 'fields' | 'sort' | 'filter' | 'group' | 'layout'
export default function CollectionTools({
  model: m,
  regroup,
}: {
  model: CollectionModel
  regroup: () => void
}) {
  const { fields, t, editField, items } = useNest()
  const { prefs, update, layout, setLayout, view, group } = m
  const [panel, show] = useState<Panel | null>(null)
  const [filterId, setFilter] = useState('')
  const drag = useColumns(fields, 'grid')
  const filterField =
    fields.find((f) => f.id === filterId) ?? m.filter ?? fields[0]
  const groupName = t('קיבוץ לפי', 'Group by')
  const fieldName = t('שדות מוצגים', 'Visible fields')
  const sortName = t('מיון', 'Sort')
  const layoutName = t('פריסה', 'Layout')
  const filterName = t('סינון', 'Filter')
  const addName = t('הוספת שדה', 'Add field')
  const controlsId = view + '-fields'
  const fieldOptions = fields.map((f) => (
    <option key={f.id} value={f.id} dir="auto">
      {f.label}
    </option>
  ))
  function tool(id: Panel, Icon: typeof Check, title: string, value?: string) {
    return (
      <button
        type="button"
        aria-label={value ? title + ' · ' + value : title}
        aria-expanded={panel === id}
        aria-controls={panel === id ? controlsId : undefined}
        className={value ? 'applied' : ''}
        onClick={() => {
          setFilter('')
          show(panel === id ? null : id)
        }}
      >
        <Icon size={16} />
        <span>
          {id === 'group' && !value ? t('ללא קיבוץ', 'Group by') : title}
        </span>
        {value && <bdi title={value}>{value}</bdi>}
        {id === 'fields' && <small>{m.visibleFields.length}</small>}
        <ChevronDown className="tool-arrow" size={13} />
      </button>
    )
  }
  function choose(id: string) {
    if (panel === 'group') {
      if (group?.id !== id) regroup()
      update({ group: id })
      show(null)
    } else {
      update({ sort: id, reverse: false })
      if (!id) show(null)
    }
  }
  function choice(id: string, label: string) {
    const active =
      (panel === 'group' ? group?.id : m.sorted ? prefs.sort : '') || ''
    return (
      <button key={id} aria-pressed={active === id} onClick={() => choose(id)}>
        {active === id && <Check size={15} />}
        <bdi>{label}</bdi>
      </button>
    )
  }
  return (
    <div
      className="collection-tools"
      role="group"
      aria-label={t('כלים לאוסף', 'Collection tools')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel) {
          e.stopPropagation()
          e.currentTarget
            .querySelector<HTMLButtonElement>('button[aria-expanded=true]')
            ?.focus()
          show(null)
        }
      }}
    >
      <div className="tool-row">
        {tool('fields', SlidersHorizontal, fieldName)}
        {tool(
          'filter',
          ListFilter,
          filterName,
          m.match && m.filter
            ? m.filter.label + ' · ' + m.match.label
            : undefined,
        )}
        {tool(
          'sort',
          ArrowUpDown,
          sortName,
          m.sorted
            ? (m.sort?.label ?? t('שם', 'Name')) + (prefs.reverse ? ' ↓' : ' ↑')
            : undefined,
        )}
        {tool('group', Columns3, groupName, group?.label)}
        {group && view === 'board' && (
          <button
            className="lane-edit"
            aria-label={t('עריכת עמודות', 'Edit lanes')}
            title={t('עריכת עמודות', 'Edit lanes')}
            onClick={() => editField(group)}
          >
            <Pencil size={15} />
          </button>
        )}
        {tool('layout', Settings2, layoutName)}
        {m.match && (
          <small className="tool-total">
            {m.rows.length} / {items.length}
          </small>
        )}
        <button
          className="tool-add"
          aria-label={addName}
          onClick={() => editField()}
        >
          <Plus size={16} />
          {addName}
        </button>
      </div>
      {panel && (
        <div className="collection-panel" id={controlsId}>
          <div className="panel-title">
            <strong>
              {
                {
                  fields: fieldName,
                  sort: sortName,
                  group: groupName,
                  filter: filterName,
                  layout: layoutName,
                }[panel]
              }
            </strong>
            <button
              className="icon"
              aria-label={t('סגירה', 'Close')}
              onClick={() => show(null)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="panel-choices">
            {panel === 'fields' &&
              fields.map((f) => (
                <div
                  className="field-switch"
                  key={f.id}
                  {...drag(f.id, f.label)}
                >
                  <label>
                    <input
                      type="checkbox"
                      checked={!m.hidden.includes(f.id)}
                      onChange={(e) =>
                        setLayout({
                          hidden: e.target.checked
                            ? m.hidden.filter((id) => id !== f.id)
                            : [...m.hidden, f.id],
                        })
                      }
                    />
                    <bdi>{f.label}</bdi>
                  </label>
                  <button
                    className="icon"
                    aria-label={
                      t('הגדרות שדה', 'Field settings') + ' ' + f.label
                    }
                    onClick={() => editField(f)}
                  >
                    <Pencil size={14} />
                  </button>
                </div>
              ))}
            {panel === 'fields' && (
              <small>
                {t(
                  'הבחירה חלה על התצוגה הנוכחית בלבד',
                  'Visibility applies to this layout only',
                )}
              </small>
            )}
            {panel === 'group' && choice('', t('ללא קיבוץ', 'No grouping'))}
            {panel === 'sort' && (
              <>
                {choice('', t('סדר ידני', 'Manual order'))}
                {choice('name', t('שם', 'Name'))}
              </>
            )}
            {(panel === 'group' || panel === 'sort') &&
              fields.map((f) => choice(f.id, f.label))}
            {panel === 'sort' && m.sorted && (
              <label>
                {t('סדר', 'Order')}
                <Select
                  value={prefs.reverse ? 'desc' : 'asc'}
                  onChange={(e) =>
                    update({ reverse: e.target.value === 'desc' })
                  }
                >
                  <option value="asc">{t('עולה', 'Ascending')}</option>
                  <option value="desc">{t('יורד', 'Descending')}</option>
                </Select>
              </label>
            )}
            {panel === 'filter' && filterField && (
              <>
                <label>
                  {t('שדה', 'Field')}
                  <Select
                    aria-label={t('שדה לסינון', 'Filter field')}
                    value={filterField.id}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    {fieldOptions}
                  </Select>
                </label>
                <label>
                  {t('ערך', 'Value')}
                  <Select
                    aria-label={t('ערך לסינון', 'Filter value')}
                    value={filterField === m.filter ? (m.match?.id ?? '') : ''}
                    onChange={(e) => {
                      update({
                        filter: {
                          field: filterField.id,
                          key: e.target.value,
                          kind: filterField.kind,
                          label: e.target.selectedOptions[0].text,
                        },
                      })
                      show(null)
                    }}
                  >
                    <option value="" disabled>
                      {t('בחירת ערך', 'Choose a value')}
                    </option>
                    {Array.from(m.filterValues(filterField).values()).map(
                      (g) => (
                        <option key={g.id} value={g.id} dir="auto">
                          {g.label}
                        </option>
                      ),
                    )}
                  </Select>
                </label>
                {prefs.filter && (
                  <button
                    onClick={() => {
                      update({ filter: undefined })
                      show(null)
                    }}
                  >
                    {t('ניקוי סינון', 'Clear filter')}
                  </button>
                )}
              </>
            )}
            {!fields.length &&
              ['filter', 'group', 'fields'].includes(panel) && (
                <span>
                  {t(
                    'אין עדיין שדות באוסף הזה',
                    'No fields in this collection yet',
                  )}
                </span>
              )}
            {panel === 'layout' && (
              <>
                <label>
                  {t('צפיפות', 'Density')}
                  <Select
                    value={layout.density ?? 'default'}
                    onChange={(e) =>
                      setLayout({
                        density: e.target.value as typeof layout.density,
                      })
                    }
                  >
                    <option value="default">
                      {t('ברירת המחדל', 'Default')}
                    </option>
                    <option value="compact">{t('צפוף', 'Compact')}</option>
                    <option value="normal">{t('רגיל', 'Normal')}</option>
                  </Select>
                </label>
                {view === 'list' && (
                  <label>
                    {t('פרטי הרשימה', 'List details')}
                    <Select
                      value={layout.details ?? 'inline'}
                      onChange={(e) =>
                        setLayout({
                          details: e.target.value as typeof layout.details,
                        })
                      }
                    >
                      <option value="minimal">{t('מינימלי', 'Minimal')}</option>
                      <option value="inline">
                        {t('בשורה אחת', 'Single line')}
                      </option>
                      <option value="expanded">{t('מורחב', 'Expanded')}</option>
                    </Select>
                  </label>
                )}
                {view !== 'list' && (
                  <label>
                    {view === 'table'
                      ? t('רוחב עמודות', 'Column width')
                      : t('גודל כרטיסים', 'Card size')}
                    <Select
                      value={layout.size ?? 'normal'}
                      onChange={(e) =>
                        setLayout({
                          size: e.target.value as typeof layout.size,
                        })
                      }
                    >
                      <option value="small">{t('קטן', 'Small')}</option>
                      <option value="normal">{t('רגיל', 'Normal')}</option>
                      <option value="large">{t('גדול', 'Large')}</option>
                    </Select>
                  </label>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={m.showEmpty}
                    onChange={(e) => setLayout({ empty: e.target.checked })}
                  />
                  {t('הצגת קבוצות ריקות', 'Show empty groups')}
                </label>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
