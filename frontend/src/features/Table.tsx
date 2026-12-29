import { columnIds, useColumns, useOrderedItems } from './reorder'
import InlineNote from './InlineNote'
import { Many, LinkValue } from './RichValue'
import { Tags, Link2, Network } from 'lucide-react'
import DatePicker from './DatePicker'
import Select from './Select'
import { shade } from '../shared'
import { useRef, useState, type KeyboardEvent } from 'react'
import {
  CalendarDays,
  ChevronDown,
  FileText,
  ListChecks,
  ListFilter,
  Plus,
  RotateCcw,
  SquareCheck,
  Type,
  X,
} from 'lucide-react'
import { useNest, type Item, type Field } from '../shared'
import './fields.css'

const kinds = {
  multi: Tags,
  url: Link2,
  relation: Network,
  number: null,
  text: Type,
  date: CalendarDays,
  status: ListChecks,
  select: ListFilter,
  checkbox: SquareCheck,
}
type Value = string[] | string | boolean | number | null

function Cell({ item, field }: { item: Item; field?: Field }) {
  const { t, write, open, childrenOf } = useNest()
  const saved = field ? (item.values[field.id] ?? null) : item.name
  const [draft, setDraft] = useState<Value>()
  const [failed, setFailed] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [pending, setPending] = useState(false)
  const returnToName = useRef(false)
  const value = draft === undefined ? saved : draft
  const label = field
    ? field.label + ' · ' + item.name
    : t('שינוי שם', 'Rename') + ' ' + item.name
  function reset() {
    setInvalid(false)
    setFailed(false)
    setDraft(undefined)
  }
  async function commit(raw: Value) {
    if (pending) return
    const next = !field
      ? String(raw).trim()
      : raw === ''
        ? null
        : field.kind === 'number' && raw !== null
          ? Number(raw)
          : raw
    if (next === saved || (!field && !next)) {
      reset()
      return
    }
    setDraft(next)
    setPending(true)
    const result = field
      ? await write(
          '/items/' + item.id + '/values/' + field.id,
          { value: next },
          'PUT',
        )
      : await write('/items/' + item.id, { name: next }, 'PATCH')
    setPending(false)
    if (result) reset()
    else setFailed(true)
  }
  function keys(ev: KeyboardEvent<HTMLInputElement>) {
    if (ev.nativeEvent.isComposing) return
    if (!field) returnToName.current = ev.key === 'Escape' || ev.key === 'Enter'
    if (ev.key === 'Escape') {
      ev.preventDefault()
      ev.stopPropagation()
      reset()
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      ev.currentTarget.blur()
    }
  }

  function control() {
    if (!field && draft === undefined) {
      const count = childrenOf(item.id).length
      return (
        <button
          type="button"
          className="item-link"
          id={'table-' + item.id}
          ref={(button) => {
            if (button && returnToName.current) {
              returnToName.current = false
              if (document.activeElement === document.body) button.focus()
            }
          }}
          title={item.name}
          onClick={() => open(item.id)}
          data-id={item.id}
          onKeyDown={(ev) => {
            if (ev.key === 'F2') {
              ev.preventDefault()
              setDraft(item.name)
            }
          }}
        >
          {item.icon ? (
            <bdi className="custom-symbol" aria-hidden="true">
              {item.icon}
            </bdi>
          ) : (
            <FileText size={16} />
          )}
          <span className="name-copy">
            <bdi>{item.name}</bdi>
          </span>
          {count > 0 && <small>{count}</small>}
        </button>
      )
    }
    if (field?.kind === 'multi' || field?.kind === 'relation')
      return (
        <Many
          label={label}
          itemId={item.id}
          field={field}
          value={Array.isArray(value) ? value : []}
          disabled={pending}
          change={commit}
          links
        />
      )
    if (field?.kind === 'date')
      return (
        <DatePicker
          label={label}
          disabled={pending}
          value={String(value ?? '')}
          onChange={commit}
        />
      )
    if (field?.kind === 'select' || field?.kind === 'status') {
      const selected = field.options.find((o) => o.id === value)
      const style = !selected
        ? 'empty'
        : selected.archived
          ? 'archived'
          : selected.is_done
            ? 'done'
            : field.kind === 'status' && selected === field.options[0]
              ? 'todo'
              : 'active'
      return (
        <div
          className={'choice ' + style}
          data-shade={selected ? shade(field, selected) : undefined}
        >
          <Select
            aria-label={label}
            value={String(value ?? '')}
            disabled={pending}
            onChange={(ev) => void commit(ev.target.value)}
          >
            {/* Replace the option so selectedcontent refreshes after clearing. */}
            <option
              key={selected ? 'clear' : 'empty'}
              value=""
              hidden={!selected}
            >
              {selected ? t('ניקוי בחירה', 'Clear selection') : ''}
            </option>
            {field.options
              .filter((o) => !o.archived || o === selected)
              .map((o) => (
                <option
                  key={o.id}
                  data-shade={shade(field, o)}
                  value={o.id}
                  disabled={o.archived}
                  dir="auto"
                >
                  {o.label}
                  {o.archived ? t(' (בארכיון)', ' (archived)') : ''}
                </option>
              ))}
          </Select>
          <ChevronDown size={14} />
        </div>
      )
    }
    if (field?.kind === 'checkbox') {
      return (
        <div className="check-cell">
          <label>
            <input
              type="checkbox"
              aria-label={label}
              checked={value === true}
              disabled={pending}
              ref={(el) => {
                if (el) el.indeterminate = value === null
              }}
              onChange={(ev) => void commit(ev.target.checked)}
            />
          </label>
          {value !== null && (
            <button
              type="button"
              className="icon"
              disabled={pending}
              aria-label={t('ניקוי', 'Clear') + ' ' + label}
              onClick={() => void commit(null)}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )
    }
    return (
      <input
        aria-label={label}
        type={field?.kind ?? 'text'}
        pattern={
          field?.kind === 'url' ? '[Hh][Tt][Tt][Pp][Ss]?://.+' : undefined
        }
        autoFocus={!field}
        step={field?.kind === 'number' ? 'any' : undefined}
        className="cell-input"
        dir={field?.kind === 'number' ? 'ltr' : 'auto'}
        value={String(value ?? '')}
        placeholder="—"
        onChange={(ev) => {
          setDraft(ev.target.value)
          setInvalid(!ev.target.validity.valid)
        }}
        readOnly={pending}
        onKeyDown={keys}
        onBlur={(ev) => {
          if (!ev.target.validity.valid) {
            setInvalid(true)
            return
          }
          if (draft !== undefined && !failed) void commit(draft)
        }}
      />
    )
  }
  return (
    <td className={field ? undefined : 'name-cell'}>
      <div className="cell">
        {control()}
        {!field && draft === undefined && item.note && (
          <InlineNote item={item} />
        )}
        {field?.kind === 'url' && (
          <LinkValue iconOnly value={String(saved ?? '')} />
        )}
      </div>
      {(failed || invalid) && (
        <div className="cell-error" role="alert">
          <span>
            {invalid
              ? t('ערך שגוי', 'Invalid value')
              : t('לא נשמר', 'Not saved')}
          </span>
          <button
            className="icon"
            disabled={invalid}
            aria-label={t('ניסיון חוזר', 'Retry')}
            onClick={() => void commit(value)}
          >
            <RotateCcw size={15} />
          </button>
          <button
            className="icon"
            aria-label={t('ביטול', 'Discard')}
            onClick={reset}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </td>
  )
}

export default function Table({ composing }: { composing: boolean }) {
  const { items, fields, visibleFields = fields, t, editField, add } = useNest()
  const rowDrag = useOrderedItems('vertical', '.name-cell')
  const columnDrag = useColumns(fields, 'horizontal', undefined, visibleFields)
  const byId = new Map(visibleFields.map((f) => [f.id, f]))
  const columns = columnIds(visibleFields).map((id) => byId.get(id))
  const name = t('שם', 'Name')
  const addLabel = t('הוספת עמודה', 'Add column')
  return (
    <>
      <div className="table-scroll">
        <table
          className="field-table"
          onFocus={(e) => {
            // Tabbing can leave a partially visible control behind the frozen name.
            if (
              e.target.matches(':focus-visible') &&
              !e.target.closest('.calendar, .name-cell:first-child')
            )
              e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }}
        >
          <thead>
            <tr>
              {columns.map((field) => {
                if (!field)
                  return (
                    <th
                      key="name"
                      scope="col"
                      className="name-cell"
                      tabIndex={fields.length ? 0 : undefined}
                      {...columnDrag('name', name)}
                    >
                      {name}
                    </th>
                  )
                const Icon = kinds[field.kind]
                return (
                  <th
                    key={field.id}
                    scope="col"
                    data-kind={field.kind}
                    {...columnDrag(field.id, field.label)}
                  >
                    <button
                      type="button"
                      title={field.label}
                      onClick={() => editField(field)}
                      aria-label={
                        t('עריכת שדה', 'Edit field') + ' ' + field.label
                      }
                    >
                      {Icon && <Icon size={15} />}
                      <bdi>{field.label}</bdi>
                      {field.kind === 'number' && (
                        <span
                          className="numeric-hint"
                          dir="ltr"
                          aria-hidden="true"
                        >
                          123
                        </span>
                      )}
                      <ChevronDown size={14} />
                    </button>
                  </th>
                )
              })}
              <th>
                <button
                  type="button"
                  aria-label={addLabel}
                  title={addLabel}
                  onClick={() => editField()}
                >
                  <Plus size={18} />
                  {fields.length === 0 && addLabel}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                data-item={item.id}
                key={item.id}
                {...rowDrag(item.id, item.name)}
              >
                {columns.map((field) => (
                  <Cell key={field?.id ?? 'name'} item={item} field={field} />
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!composing && (
        <div className="field-actions table-actions">
          <button className="btn" onClick={() => add()}>
            <Plus size={16} />
            {t('הוספת פריט', 'Add item')}
          </button>
        </div>
      )}
    </>
  )
}
