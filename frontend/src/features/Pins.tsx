import { useReorder } from './reorder'
import { useState, useEffect } from 'react'
import { Bookmark, Pin, PinOff, FileText } from 'lucide-react'
import { useNest, type Item } from '../shared'

const storageKey = 'nest-pins'
function readPins(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(saved)
      ? [...new Set<string>(saved.filter((id) => typeof id === 'string'))]
      : []
  } catch {
    return []
  }
}

export function usePins() {
  const [pins, setPins] = useState(readPins)
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key === storageKey) setPins(readPins())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function togglePin(id: string) {
    const next = pins.includes(id)
      ? pins.filter((p) => p !== id)
      : [...pins, id]
    orderPins(next)
  }
  function orderPins(next: string[]) {
    setPins(next)
    localStorage.setItem(storageKey, JSON.stringify(next))
  }
  return { pins, togglePin, orderPins }
}

export function PinButton({
  id,
  name,
  remove = false,
}: {
  id: string
  name: string
  remove?: boolean
}) {
  const { pins, togglePin, t } = useNest()
  const pinned = pins.includes(id)
  const label = pinned ? t('ביטול נעיצה', 'Unpin') : t('נעיצה', 'Pin')
  return (
    <button
      type="button"
      className="icon pin-toggle"
      title={label}
      aria-label={label + ' · ' + name}
      aria-pressed={pinned}
      onClick={() => togglePin(id)}
    >
      {remove ? (
        <PinOff size={15} />
      ) : (
        <Pin size={17} fill={pinned ? 'currentColor' : 'none'} />
      )}
    </button>
  )
}

export function Pinned({
  route,
  index,
}: {
  route: string | null
  index: Map<string, Item>
}) {
  const { pins, state, paths, t, open, orderPins } = useNest()
  const drag = useReorder('vertical', pins, orderPins, '.pin-open')
  const rows = pins.map((id) => {
    const item = paths.has(id) ? index.get(id) : undefined
    const view = state.smart_views.find((v) => 'smart:' + v.id === id)
    const name = item?.name ?? view?.name
    if (!name) return null
    return (
      <div
        key={id}
        data-item={item?.id}
        className="pin-row"
        {...drag(id, name)}
      >
        <button
          className="pin-open"
          title={paths.get(id) ?? name}
          aria-current={route === id ? 'page' : undefined}
          onClick={() => open(id)}
        >
          {view ? (
            <Bookmark size={16} />
          ) : item?.icon ? (
            <bdi className="custom-symbol">{item.icon}</bdi>
          ) : (
            <FileText size={16} />
          )}
          <bdi>{name}</bdi>
        </button>
        <PinButton id={id} name={name} remove />
      </div>
    )
  })
  if (!rows.some(Boolean)) return null
  return (
    <section className="pinned">
      <h3>{t('נעוצים', 'Pinned')}</h3>
      <div>{rows}</div>
    </section>
  )
}
