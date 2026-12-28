import { useState } from 'react'
import { FileText, Folder, Plus, SlidersHorizontal } from 'lucide-react'
import { useNest } from '../shared'
import { RichValue } from './RichValue'
import { EditItemButton } from './ItemMenu'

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
  const visible = fields.filter((f) => !hidden.includes(f.id))
  return (
    <>
      <div className="gallery-tools">
        {!!fields.length && (
          <details>
            <summary className="btn">
              <SlidersHorizontal size={15} />
              {t('שדות מוצגים', 'Visible fields')}
            </summary>
            <div>
              {fields.map((f) => (
                <label key={f.id}>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(f.id)}
                    onChange={() => toggle(f.id)}
                  />
                  <bdi>{f.label}</bdi>
                </label>
              ))}
            </div>
          </details>
        )}
        <button className="btn" onClick={() => editField()}>
          <Plus size={15} />
          {t('הוספת שדה', 'Add field')}
        </button>
      </div>
      <div className="gallery-grid">
        {items.map((item) => {
          const count = childrenOf(item.id).length
          const Icon = count ? Folder : FileText
          const progress = item.progress
          return (
            <article className="gallery-card" key={item.id}>
              <div className="gallery-heading">
                <button onClick={() => open(item.id)} data-id={item.id}>
                  <span>{item.icon || <Icon size={18} />}</span>
                  <bdi>{item.name}</bdi>
                </button>
                {count > 0 && <small>{count}</small>}
                <EditItemButton item={item} />
              </div>
              {item.note && <p dir="auto">{item.note}</p>}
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
