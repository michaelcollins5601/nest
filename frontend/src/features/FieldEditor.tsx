import { useReorder } from './reorder'
import { useRef, useState } from 'react'
import { Archive, ArchiveRestore, Plus, Trash2, X } from 'lucide-react'
import { useNest, type Field, type Kind, type Option } from '../shared'
import Select from './Select'
import './fields.css'

type DraftOption = Omit<Option, 'id'> & { id?: string }
const newOption = (label = '', is_done = false): DraftOption => ({
  label,
  is_done,
  archived: false,
})

export default function FieldEditor({
  field,
  close,
}: {
  field?: Field
  close: () => void
}) {
  const { t, state, parent, items, write, busy } = useNest()
  const [name, setName] = useState(field?.label ?? '')
  const [kind, setKind] = useState<Kind>(field?.kind ?? 'text')
  const [role, setRole] = useState<Field['role']>(field?.role ?? null)
  const savedChoices = field?.options.length ? field.options : undefined
  const [choices, setChoices] = useState<
    Record<'multi' | 'select' | 'status', DraftOption[]>
  >({
    status: savedChoices ?? [
      newOption(t('לביצוע', 'To do')),
      newOption(t('בתהליך', 'In progress')),
      newOption(t('הושלם', 'Done'), true),
    ],
    multi: savedChoices ?? [newOption()],
    select: savedChoices ?? [newOption()],
  })
  const [failed, setFailed] = useState(false)
  const lastOption = useRef<HTMLInputElement>(null)
  const kinds: Record<Kind, string> = {
    multi: t('בחירה מרובה', 'Multi-select'),
    url: t('כתובת אינטרנט', 'URL'),
    relation: t('קישור לפריטים', 'Related items'),
    text: t('טקסט', 'Text'),
    number: t('מספר', 'Number'),
    date: t('תאריך', 'Date'),
    checkbox: t('תיבת סימון', 'Checkbox'),
    select: t('בחירה', 'Select'),
    status: t('סטטוס', 'Status'),
  }
  const options =
    kind === 'multi' || kind === 'select' || kind === 'status'
      ? choices[kind]
      : undefined
  const active = options?.filter((o) => !o.archived)
  const owner =
    state.items.find((i) => i.id === parent)?.name ??
    t('המרחב שלי', 'My workspace')
  const labels = active?.map((o) => o.label.trim().toLowerCase())
  const incompatible =
    field &&
    field.kind !== kind &&
    state.items.some((item) => item.values[field.id] != null) &&
    !(
      ['select', 'status'].includes(field.kind) &&
      ['select', 'status', 'multi', 'text'].includes(kind)
    ) &&
    !(field.kind === 'multi' && kind === 'text')
  const error = incompatible
    ? t(
        'הערכים הקיימים אינם מתאימים לסוג הזה. יש לבחור סוג אחר או לנקות את הערכים תחילה.',
        'Existing values cannot be converted to this type. Choose another type or clear the values first.',
      )
    : !labels
      ? null
      : !labels.length
        ? t('נדרשת לפחות אפשרות פעילה אחת', 'Keep at least one active option')
        : labels.length !== new Set(labels).size
          ? t('לכל אפשרות נדרש שם שונה', 'Use a different name for each option')
          : null

  function update(next: DraftOption[]) {
    setChoices({ ...choices, [kind]: next })
  }
  const optionIds = options?.map((o, i) => o.id ?? String(i)) ?? []
  const dragOption = useReorder('vertical', optionIds, (next) => {
    if (options) update(next.map((id) => options[optionIds.indexOf(id)]))
  })
  function change(index: number, patch: Partial<DraftOption>) {
    update(options!.map((o, i) => (i === index ? { ...o, ...patch } : o)))
  }
  async function save(archive = false) {
    if (busy) return
    setFailed(false)
    const values = {
      kind,
      role,
      label: name.trim(),
      options: options?.map((o) => ({
        ...o,
        is_done: kind === 'status' && o.is_done,
        label: o.label.trim(),
      })),
    }
    const result = field
      ? await write(
          '/fields/' + field.id,
          archive ? { archived: true } : values,
          'PATCH',
        )
      : await write('/fields', { ...values, owner_id: parent })
    if (result) close()
    else setFailed(true)
  }
  return (
    <form
      className="field-form"
      onSubmit={(ev) => {
        ev.preventDefault()
        void save()
      }}
    >
      <h2 id="modal-heading">
        {field ? t('עריכת שדה', 'Edit field') : t('הוספת שדה', 'Add field')}
      </h2>
      <p>
        {t('שדה לפריטים ישירות בתוך', 'For direct children of')}{' '}
        <bdi>{owner}</bdi> ({items.length})
      </p>
      <label>
        {t('שם השדה', 'Field name')}
        <input
          className="input"
          dir="auto"
          autoFocus
          required
          value={name}
          onChange={(ev) => setName(ev.target.value)}
          placeholder={t('למשל, נקודות זכות', 'e.g. Credits')}
        />
      </label>
      <label>
        {t('סוג השדה', 'Field type')}
        <Select
          className="input"
          value={kind}
          onChange={(ev) => {
            const next = ev.target.value as Kind
            setFailed(false)
            if (
              options &&
              field &&
              ['select', 'status', 'multi'].includes(next)
            )
              setChoices({ ...choices, [next]: options })
            setRole(next === field?.kind ? field.role : null)
            setKind(next)
          }}
        >
          {Object.entries(kinds).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </label>
      {['status', 'date', 'checkbox'].includes(kind) && (
        <label className="role-choice">
          <input
            type="checkbox"
            checked={!!role}
            onChange={(ev) =>
              setRole(
                ev.target.checked
                  ? kind === 'date'
                    ? 'due'
                    : 'completion'
                  : null,
              )
            }
          />
          {kind === 'date'
            ? t('שימוש כתאריך יעד', 'Use as due date')
            : t('שימוש לסימון השלמה', 'Use for completion')}
        </label>
      )}
      {role === 'completion' &&
        kind === 'status' &&
        !active?.some((o) => o.is_done) && (
          <p role="alert">
            {t(
              'יש לסמן לפחות אפשרות אחת כהושלמה',
              'Mark at least one active option as done',
            )}
          </p>
        )}
      {options && (
        <fieldset>
          <legend>{t('אפשרויות', 'Options')}</legend>
          {options.map((o, i) => {
            const action = o.id
              ? o.archived
                ? t('שחזור', 'Restore')
                : t('העברה לארכיון', 'Archive')
              : t('הסרה', 'Remove')
            return (
              <div
                key={o.id ?? i}
                className="option-edit"
                {...dragOption(optionIds[i], o.label || t('אפשרות', 'Option'))}
              >
                <input
                  data-order-input=""
                  ref={i === options.length - 1 ? lastOption : undefined}
                  className="input"
                  dir="auto"
                  placeholder={t('אפשרות', 'Option') + ' ' + (i + 1)}
                  aria-label={t('אפשרות', 'Option') + ' ' + (i + 1)}
                  value={o.label}
                  required
                  disabled={o.archived}
                  onChange={(ev) => change(i, { label: ev.target.value })}
                />
                {kind === 'status' && (
                  <label>
                    <input
                      type="checkbox"
                      checked={o.is_done}
                      disabled={o.archived}
                      onChange={(ev) =>
                        change(i, { is_done: ev.target.checked })
                      }
                    />
                    {t('הושלם', 'Done')}
                  </label>
                )}
                <button
                  className="icon"
                  type="button"
                  aria-label={action + ' ' + (o.label || i + 1)}
                  title={action}
                  onClick={() =>
                    o.id
                      ? change(i, { archived: !o.archived })
                      : update(options.filter((_, j) => i !== j))
                  }
                >
                  {!o.id ? (
                    <X size={16} />
                  ) : o.archived ? (
                    <ArchiveRestore size={16} />
                  ) : (
                    <Archive size={16} />
                  )}
                </button>
              </div>
            )
          })}
          <button
            className="btn"
            type="button"
            onClick={() => {
              update([...options, newOption()])
              requestAnimationFrame(() => lastOption.current?.focus())
            }}
          >
            <Plus size={16} />
            {t('הוספת אפשרות', 'Add option')}
          </button>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      {failed && (
        <p role="alert">
          {t(
            'השמירה נכשלה. השינויים נשארו בטופס.',
            'Save failed. Your draft is still here.',
          )}
        </p>
      )}
      <div className="field-actions">
        {field && (
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => void save(true)}
          >
            <Trash2 size={15} />
            {t('העברה לסל המחזור', 'Move to trash')}
          </button>
        )}
        <button className="btn" type="button" onClick={close}>
          {t('ביטול', 'Cancel')}
        </button>
        <button
          className="btn primary"
          type="submit"
          disabled={
            (role === 'completion' &&
              kind === 'status' &&
              !active?.some((o) => o.is_done)) ||
            busy ||
            !name.trim() ||
            !!error ||
            labels?.includes('')
          }
        >
          {t('שמירה', 'Save')}
        </button>
      </div>
    </form>
  )
}
