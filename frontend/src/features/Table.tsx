import { Many, LinkValue } from './RichValue'
import { Tags, Link2, Network } from 'lucide-react'
import DatePicker from './DatePicker'
import Select from './Select'
import { shade } from '../shared'
import { useRef, useState, type KeyboardEvent } from 'react'
import {
  ArchiveRestore,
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
            {item.note && (
              <bdi className="note-line" aria-hidden="true">
                {item.note}
              </bdi>
            )}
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
            <option value="">{t('ללא ערך', 'No value')}</option>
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
    <td>
      <div className="cell">
        {control()}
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
  const { state, parent, items, fields, t, editField, add, write, busy } =
    useNest()
  const archived = state.fields.filter(
    (f) => f.archived && f.owner_id === parent,
  )
  const addLabel = t('הוספת שדה', 'Add field')
  return (
    <>
      <div className="table-scroll">
        <table
          className="field-table"
          onFocus={(e) => {
            // Tabbing can leave a partially visible control behind the frozen name.
            if (
              e.target.matches(':focus-visible') &&
              !e.target.closest('.calendar, td:first-child')
            )
              e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }}
        >
          <thead>
            <tr>
              <th scope="col">{t('שם', 'Name')}</th>
              {fields.map((field) => {
                const Icon = kinds[field.kind]
                return (
                  <th key={field.id} scope="col" data-kind={field.kind}>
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
              <tr data-item={item.id} key={item.id}>
                <Cell item={item} />
                {fields.map((field) => (
                  <Cell key={field.id} item={item} field={field} />
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(!composing || archived.length > 0) && (
        <div className="field-actions table-actions">
          {!composing && (
            <button className="btn" onClick={() => add()}>
              <Plus size={16} />
              {t('הוספת פריט', 'Add item')}
            </button>
          )}
          {archived.length > 0 && (
            <details>
              <summary>
                {t('שדות בארכיון', 'Archived fields')} ({archived.length})
              </summary>
              {archived.map((f) => (
                <button
                  key={f.id}
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    void write('/fields/' + f.id, { archived: false }, 'PATCH')
                  }
                >
                  <ArchiveRestore size={16} />
                  {t('שחזור', 'Restore')} <bdi>{f.label}</bdi>
                </button>
              ))}
            </details>
          )}
        </div>
      )}
    </>
  )
}
