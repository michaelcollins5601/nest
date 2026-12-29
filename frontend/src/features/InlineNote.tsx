import { useRef, useState } from 'react'
import { useNest, type Item } from '../shared'

export default function InlineNote({
  item,
  className = 'note-line',
}: {
  item: Item
  className?: string
}) {
  const { t, write } = useNest()
  const [draft, setDraft] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const returning = useRef(false)
  const label = t('עריכת הערה', 'Edit note') + ' · ' + item.name
  async function save() {
    if (saving || draft === undefined) return
    if (draft !== item.note) {
      setSaving(true)
      const saved = await write('/items/' + item.id, { note: draft }, 'PATCH')
      setSaving(false)
      if (!saved) {
        setFailed(true)
        returning.current = false
        return
      }
    }
    setDraft(undefined)
  }
  if (draft !== undefined)
    return (
      <textarea
        autoFocus
        dir="auto"
        rows={2}
        className="input note-editor"
        aria-label={label}
        aria-invalid={failed}
        readOnly={saving}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          setFailed(false)
        }}
        onBlur={() => {
          if (!failed) void save()
        }}
        onKeyDown={(e) => {
          if (saving || e.nativeEvent.isComposing) return
          if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
            e.preventDefault()
            e.stopPropagation()
            returning.current = true
            if (e.key === 'Escape') setDraft(undefined)
            else void save()
          }
        }}
      />
    )
  if (!item.note) return null
  return (
    <button
      type="button"
      className={'inline-note ' + className}
      aria-label={label}
      aria-description={item.note}
      title={label}
      ref={(el) => {
        if (el && returning.current) {
          returning.current = false
          if (document.activeElement === document.body)
            el.focus({ preventScroll: true })
        }
      }}
      onClick={() => {
        setFailed(false)
        setDraft(item.note)
      }}
    >
      <bdi>{item.note}</bdi>
    </button>
  )
}
