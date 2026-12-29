import { ExternalLink, Link2, X } from 'lucide-react'
import { useNest, shade, type Field, type Item } from '../shared'
import Select from './Select'
import './gallery.css'

export function external(value: string) {
  if (!/^https?:\/\//i.test(value)) return null
  try {
    const url = new URL(value)
    return url.hostname ? url : null
  } catch {
    return null
  }
}

export function LinkValue({
  value,
  iconOnly = false,
}: {
  value: string
  iconOnly?: boolean
}) {
  const url = external(value)
  if (!url) return null
  return (
    <a
      className="web-link"
      target="_blank"
      href={url.href}
      rel="noopener noreferrer"
      title={url.href}
      aria-label={url.href}
    >
      <ExternalLink size={15} />
      {!iconOnly && <bdi>{url.hostname}</bdi>}
    </a>
  )
}

export function Many({
  field,
  value,
  itemId,
  disabled,
  label,
  change,
  links = false,
}: {
  field: Field
  value: string[]
  itemId: string
  disabled?: boolean
  label: string
  change?: (v: string[] | null) => void
  links?: boolean
}) {
  const { t, paths, state, open } = useNest()
  const relation = field.kind === 'relation'
  const choices = relation
    ? [...paths].filter(([id]) => id !== itemId)
    : field.options
        .filter((o) => !o.archived)
        .map((o) => [o.id, o.label] as const)
  const remaining = choices.filter(([id]) => !value.includes(id))
  return (
    <div className="many">
      {value.map((id) => {
        const opt = field.options.find((o) => o.id === id)
        const archived = relation ? !paths.has(id) : opt?.archived
        const text = relation
          ? state.items.find((x) => x.id === id)?.name
          : opt?.label
        const content = (
          <bdi>
            {text}
            {archived ? ' · ' + t('לא פעיל', 'Inactive') : ''}
          </bdi>
        )
        return (
          <span
            key={id}
            className="many-chip"
            data-shade={opt && shade(field, opt)}
            title={paths.get(id) ?? text}
          >
            {relation && !archived && links ? (
              <button type="button" onClick={() => open(id)}>
                <Link2 size={13} />
                {content}
              </button>
            ) : (
              content
            )}
            {change && (
              <button
                type="button"
                className="remove-choice"
                disabled={disabled}
                aria-label={t('הסרה של ', 'Remove ') + text}
                onClick={() =>
                  change(
                    value.length === 1 ? null : value.filter((v) => v !== id),
                  )
                }
              >
                <X size={14} />
              </button>
            )}
          </span>
        )
      })}
      {change && remaining.length > 0 && (
        <Select
          disabled={disabled}
          aria-label={t('הוספה אל ', 'Add to ') + label}
          value=""
          onChange={(ev) => {
            if (ev.target.value) change([...value, ev.target.value])
          }}
        >
          <option value="" disabled>
            {relation
              ? t('+ קישור לפריט', '+ Link item')
              : t('+ בחירה', '+ Select')}
          </option>
          {remaining.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </Select>
      )}
      {change && !choices.length && !value.length && (
        <small>{t('אין פריטים זמינים', 'No items available')}</small>
      )}
    </div>
  )
}

export function RichValue({ item, field }: { item: Item; field: Field }) {
  const { t, he } = useNest()
  const value = item.values[field.id]
  if (value == null) return null
  if (Array.isArray(value))
    return (
      <Many
        field={field}
        itemId={item.id}
        label={field.label}
        value={value}
        links
      />
    )
  if (field.kind === 'url') return <LinkValue value={String(value)} />
  if (field.kind === 'date')
    return (
      <bdi>
        {new Date(value + 'T12:00:00').toLocaleDateString(
          he ? 'he-IL' : 'en-GB',
          { day: 'numeric', month: 'short', year: 'numeric' },
        )}
      </bdi>
    )
  if (typeof value === 'boolean')
    return <span>{value ? t('כן', 'Yes') : t('לא', 'No')}</span>
  const opt = field.options.find((o) => o.id === value)
  if (opt)
    return (
      <span className="many-chip" data-shade={shade(field, opt)}>
        <bdi>
          {opt.label}
          {opt.archived ? ' · ' + t('בארכיון', 'Archived') : ''}
        </bdi>
      </span>
    )
  return <bdi>{value}</bdi>
}
