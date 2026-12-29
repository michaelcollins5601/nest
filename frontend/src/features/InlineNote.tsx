import { useRef, useState } from 'react'
import { useNest, type Item, type Attachment } from '../shared'

export default function InlineNote({
  item,
  after,
  placeholder,
  startEditing = false,
  onFinish,
  className = 'note-line',
}: {
  item: Item
  after?: Attachment
  placeholder?: string
  startEditing?: boolean
  onFinish?: () => void
  className?: string
}) {
  const { t, write } = useNest()
  const text = after ? after.text : item.note
  const [draft, setDraft] = useState<string | undefined>(
    startEditing ? text : undefined,
  )
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const returning = useRef(false)
  const label = after
    ? t('טקסט מתחת לקובץ', 'Text below file') + ' · ' + after.name
    : t('עריכת הערה', 'Edit note') + ' · ' + item.name
  function finish() {
    setDraft(undefined)
    onFinish?.()
  }
  async function save() {
    if (saving || draft === undefined) return
    if (draft !== text) {
      setSaving(true)
      const saved = after
        ? await write(
            '/items/' + item.id + '/attachments/' + after.id,
            { text: draft },
            'PATCH',
          )
        : await write('/items/' + item.id, { note: draft }, 'PATCH')
      setSaving(false)
      if (!saved) {
        setFailed(true)
        returning.current = false
        return
      }
    }
    finish()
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
            if (e.key === 'Escape') finish()
            else void save()
          }
        }}
      />
    )
  if (!text && !placeholder) return null
  return (
    <button
      type="button"
      className={(text ? 'inline-note ' : 'empty-note ') + className}
      aria-label={text ? label : placeholder}
      aria-description={text}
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
        setDraft(text)
      }}
    >
      <bdi>{text || placeholder}</bdi>
    </button>
  )
}
