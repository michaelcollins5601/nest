import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Eraser } from 'lucide-react'
import { useNest } from '../shared'

const symbols = [
  '📁',
  '📚',
  '🎓',
  '📝',
  '🧠',
  '🧮',
  '🔬',
  '💻',
  '💼',
  '📊',
  '📈',
  '🗂️',
  '🛠️',
  '⚙️',
  '🧪',
  '🚀',
  '📌',
  '🎯',
  '⭐',
  '💡',
  '🔥',
  '✅',
  '⏳',
  '📅',
  '🏠',
  '🌿',
  '💰',
  '🛒',
  '🏃',
  '🎨',
  '🎵',
  '❤️',
]

export default function IconPicker({
  value,
  change,
}: {
  value: string
  change: (next: string) => void
}) {
  const { t } = useNest()
  const [expanded, setExpanded] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (expanded) options.current?.scrollIntoView({ block: 'nearest' })
    else if (trigger.current === document.activeElement)
      trigger.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded])
  function choose(symbol: string) {
    change(symbol)
    trigger.current?.focus()
    setExpanded(false)
  }
  return (
    <div
      className="item-icon-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) {
          e.stopPropagation()
          e.preventDefault()
          trigger.current?.focus()
          setExpanded(false)
        }
      }}
    >
      <label>
        {t('אייקון', 'Icon')}
        <button
          type="button"
          ref={trigger}
          className="input icon-trigger"
          aria-label={t('אייקון', 'Icon')}
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <bdi>{value || '📁'}</bdi>
          <ChevronDown size={13} aria-hidden />
        </button>
      </label>
      {expanded && (
        <div
          className="icon-options"
          ref={options}
          role="group"
          aria-label={t('בחירת אימוג׳י', 'Choose emoji')}
          onMouseDown={(e) => {
            if (e.target instanceof Element && e.target.closest('button'))
              e.preventDefault()
          }}
        >
          {symbols.map((symbol) => (
            <button
              type="button"
              key={symbol}
              aria-pressed={symbol === value}
              onClick={() => choose(symbol)}
            >
              {symbol}
            </button>
          ))}
          <input
            aria-label={t('אייקון מותאם אישית', 'Custom icon')}
            placeholder={t('הדבקת אימוג׳י אחר…', 'Paste another emoji…')}
            className="input custom-icon"
            dir="auto"
            maxLength={16}
            value={value}
            onFocus={(e) => e.target.select()}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                choose(value)
              }
            }}
          />
          <button
            type="button"
            className="icon-clear"
            disabled={!value}
            onClick={() => choose('')}
          >
            <Eraser size={14} />
            {t('ניקוי אייקון', 'Clear icon')}
          </button>
        </div>
      )}
    </div>
  )
}
