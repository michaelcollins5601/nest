import { CalendarArrowUp, CheckCircle2, Circle } from 'lucide-react'
import { shade, useNest, type Field, type Item } from '../shared'
import { iso } from './DatePicker'
import Select from './Select'

function tomorrow() {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  return iso(date)
}

export default function QuickActions({
  item,
  fields,
  date,
  dateIds,
}: {
  item: Item
  fields: Field[]
  date: string | null
  dateIds: string[] | null
}) {
  const { write, busy, t } = useNest()
  const statuses = fields.filter((f) => f.kind === 'status')
  const completion = fields.find((f) => f.role === 'completion')
  const targets = completion ? [completion] : statuses
  const doneOptions = targets.flatMap((f) =>
    f.options
      .filter((o) => o.is_done && !o.archived)
      .map((o) => ({ field: f, option: o })),
  )
  const done =
    completion?.kind === 'checkbox'
      ? item.values[completion.id] === true
      : doneOptions.some(
          ({ field, option }) => item.values[field.id] === option.id,
        )
  const check =
    completion?.kind === 'checkbox'
      ? completion
      : doneOptions.length === 1
        ? doneOptions[0].field
        : null
  // Only a date that contributed to the displayed match may be rescheduled.
  const dates = fields.filter(
    (f) =>
      f.kind === 'date' &&
      (dateIds ? dateIds.includes(f.id) : f.role === 'due') &&
      (item.values[f.id] ?? null) === date,
  )
  function setValue(fieldId: string, value: string | boolean | null) {
    void write('/items/' + item.id + '/values/' + fieldId, { value }, 'PUT')
  }
  const alreadyTomorrow = date === tomorrow()
  const move = t('העברה למחר', 'Move to tomorrow')
  const complete = t('סימון כהושלם', 'Mark complete')
  const toggle =
    (done ? t('פתיחה מחדש', 'Reopen') : complete) + ' · ' + item.name
  return (
    <>
      {check && (!done || check.kind === 'checkbox') && (
        <button
          className="icon quick-complete"
          title={toggle}
          aria-label={toggle}
          disabled={busy}
          onClick={() =>
            setValue(
              check.id,
              check.kind === 'checkbox' ? !done : doneOptions[0].option.id,
            )
          }
        >
          {done ? <CheckCircle2 size={19} /> : <Circle size={19} />}
        </button>
      )}
      {statuses.map((f) => {
        const value = item.values[f.id] ?? ''
        const selected = f.options.find((o) => o.id === value)
        return (
          <Select
            key={f.id}
            className="quick-status"
            disabled={busy}
            aria-label={f.label + ' · ' + item.name}
            title={f.label}
            data-shade={selected ? shade(f, selected) : undefined}
            value={String(value)}
            onChange={(e) => setValue(f.id, e.target.value || null)}
          >
            <option value="">{f.label}</option>
            {f.options
              .filter((o) => !o.archived || o === selected)
              .map((o) => (
                <option
                  key={o.id}
                  value={o.id}
                  disabled={o.archived}
                  data-shade={shade(f, o)}
                  dir="auto"
                >
                  {o.label}
                </option>
              ))}
          </Select>
        )
      })}
      {dates.length === 1 && (
        <button
          className="icon quick-tomorrow"
          title={move + ' · ' + dates[0].label}
          aria-label={move + ' · ' + dates[0].label + ' · ' + item.name}
          disabled={busy || alreadyTomorrow}
          onClick={() => setValue(dates[0].id, tomorrow())}
        >
          <CalendarArrowUp size={18} />
        </button>
      )}
      {dates.length > 1 && (
        <Select
          className="quick-status"
          disabled={busy || alreadyTomorrow}
          aria-label={move + ' · ' + item.name}
          value=""
          onChange={(e) => setValue(e.target.value, tomorrow())}
        >
          <option disabled value="">
            {move}…
          </option>
          {dates.map((f) => (
            <option key={f.id} value={f.id} dir="auto">
              {f.label}
            </option>
          ))}
        </Select>
      )}
    </>
  )
}
