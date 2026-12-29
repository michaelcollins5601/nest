import { useState } from 'react'
import { useNest, type Field, type Item } from '../shared'
import { RichValue } from './RichValue'

export default function ItemFields({
  item,
  subset,
}: {
  item: Item
  subset?: Field[]
}) {
  const { visibleFields } = useNest()
  const fields = (subset ?? visibleFields)?.filter(
    (f) => item.values[f.id] != null,
  )
  if (!fields?.length) return null
  return (
    <dl className="item-fields">
      {fields.map((field) => (
        <div key={field.id}>
          <dt>
            <bdi>{field.label}</bdi>
          </dt>
          <dd>
            <RichValue item={item} field={field} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function ListFields({
  item,
  columns,
  slots,
}: {
  item: Item
  columns: Field[]
  slots: number
}) {
  const { t } = useNest()
  const [open, setOpen] = useState(false)
  if (!columns.length) return null
  const extra = columns.slice(slots).filter((f) => item.values[f.id] != null)
  const label = t('שדות נוספים', 'More fields') + ' · ' + item.name
  return (
    <>
      <div className="list-values">
        {columns.slice(0, slots).map((field) => {
          const value = item.values[field.id]
          return (
            <div
              className="list-value"
              key={field.id}
              title={value != null ? field.label : undefined}
            >
              {value != null && (
                <>
                  <RichValue field={field} item={item} />
                  {field.kind === 'number' && (
                    <bdi className="list-unit"> {field.label}</bdi>
                  )}
                </>
              )}
            </div>
          )
        })}
        {columns.length > slots && (
          <div className="list-overflow">
            {extra.length > 0 && (
              <button
                type="button"
                className="icon list-more"
                aria-label={label}
                title={label}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                dir="ltr"
              >
                +{extra.length}
              </button>
            )}
          </div>
        )}
      </div>
      {open && extra.length > 0 && <ItemFields item={item} subset={extra} />}
    </>
  )
}
