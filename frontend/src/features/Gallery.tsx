import { useOrderedItems } from './reorder'
import InlineNote from './InlineNote'
import ItemProgress from './ItemProgress'
import { FileText, Folder, Plus } from 'lucide-react'
import { useNest } from '../shared'
import ItemFields from './ItemFields'

export default function Gallery() {
  const { items, t, open, childrenOf, add } = useNest()
  const drag = useOrderedItems('grid')
  return (
    <div className="gallery-grid">
      {items.map((item) => {
        const count = childrenOf(item.id).length
        const Icon = count ? Folder : FileText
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
            <ItemFields item={item} />
            <ItemProgress progress={item.progress} compact />
          </article>
        )
      })}
      <button className="gallery-add" onClick={() => add()}>
        <Plus size={18} />
        {t('הוספת פריט', 'Add item')}
      </button>
    </div>
  )
}
