import { useColumns, useOrderedItems } from './reorder'
import InlineNote from './InlineNote'
import { useState } from 'react'
import { FileText, Folder, Plus, SlidersHorizontal } from 'lucide-react'
import { useNest } from '../shared'
import { RichValue } from './RichValue'

export default function Gallery() {
  const { parent } = useNest()
  return (
    <Cards
      key={parent}
      storageKey={'nest-gallery-hidden-' + (parent ?? 'root')}
    />
  )
}
function Cards({ storageKey }: { storageKey: string }) {
  const { items, fields, t, open, editField, childrenOf, add } = useNest()
  const [showFields, setShowFields] = useState(false)
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
      return Array.isArray(ids) ? ids : []
    } catch {
      return []
    }
  })
  function toggle(id: string) {
    const next = hidden.includes(id)
      ? hidden.filter((x) => x !== id)
      : [...hidden, id]
    setHidden(next)
    localStorage.setItem(storageKey, JSON.stringify(next))
  }
  const drag = useOrderedItems('grid')
  const columnDrag = useColumns(fields, 'grid')
  const visible = fields.filter((f) => !hidden.includes(f.id))
  return (
    <>
      <div className="gallery-tools">
        {!!fields.length && (
          <button
            className="btn"
            aria-expanded={showFields}
            aria-controls="gallery-fields"
            onClick={() => setShowFields(!showFields)}
          >
            <SlidersHorizontal size={15} />
            {t('שדות מוצגים', 'Visible fields')}
          </button>
        )}
        <button className="btn" onClick={() => editField()}>
          <Plus size={15} />
          {t('הוספת שדה', 'Add field')}
        </button>
        <div id="gallery-fields" hidden={!showFields || !fields.length}>
          {fields.map((f) => (
            <label key={f.id} {...columnDrag(f.id, f.label)}>
              <input
                type="checkbox"
                checked={!hidden.includes(f.id)}
                onChange={() => toggle(f.id)}
              />
              <bdi>{f.label}</bdi>
            </label>
          ))}
        </div>
      </div>
      <div className="gallery-grid">
        {items.map((item) => {
          const count = childrenOf(item.id).length
          const Icon = count ? Folder : FileText
          const progress = item.progress
          return (
            <article
              {...drag(item.id, item.name)}
              className="gallery-card"
              data-item={item.id}
              key={item.id}
              onClick={(e) => {
                if (
                  (e.target instanceof Element &&
                    e.target.closest('a,button,textarea')) ||
                  !window.getSelection()?.isCollapsed
                )
                  return
                document
                  .getElementById('card-' + item.id)
                  ?.focus({ preventScroll: true })
                open(item.id)
              }}
            >
              <div className="gallery-heading">
                <button
                  id={'card-' + item.id}
                  onClick={() => open(item.id)}
                  data-id={item.id}
                >
                  <span aria-hidden="true">
                    {item.icon || <Icon size={18} />}
                  </span>
                  <bdi>{item.name}</bdi>
                </button>
                {count > 0 && <small>{count}</small>}
              </div>
              {item.note && <InlineNote item={item} className="gallery-note" />}
              <dl>
                {visible
                  .filter((f) => item.values[f.id] != null)
                  .map((f) => (
                    <div key={f.id}>
                      <dt>
                        <bdi>{f.label}</bdi>
                      </dt>
                      <dd>
                        <RichValue item={item} field={f} />
                      </dd>
                    </div>
                  ))}
              </dl>
              {progress && progress.total > 0 && (
                <div className="gallery-progress">
                  <progress
                    aria-label={t('התקדמות', 'Progress')}
                    value={progress.done}
                    max={progress.total}
                  />
                  <bdi dir="ltr">
                    {progress.done} / {progress.total}
                  </bdi>
                </div>
              )}
            </article>
          )
        })}
        <button className="gallery-add" onClick={() => add()}>
          <Plus size={18} />
          {t('הוספת פריט', 'Add item')}
        </button>
      </div>
    </>
  )
}
