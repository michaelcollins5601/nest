import { useRef, useState } from 'react'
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
  const input = useRef<HTMLInputElement>(null)
  function choose(symbol: string) {
    change(symbol)
    input.current?.focus()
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
          input.current?.focus()
          setExpanded(false)
        }
      }}
    >
      <label>
        {t('אייקון', 'Icon')}
        <input
          ref={input}
          dir="auto"
          className="input icon-input"
          maxLength={16}
          value={value}
          placeholder="📁"
          onClick={() => setExpanded(true)}
          onFocus={(e) => {
            e.target.select()
            setExpanded(true)
          }}
          onChange={(e) => {
            change(e.target.value)
            setExpanded(false)
          }}
        />
        <ChevronDown size={13} aria-hidden />
      </label>
      {expanded && (
        <div
          className="icon-options"
          role="group"
          aria-label={t('בחירת אימוג׳י', 'Choose emoji')}
          onMouseDown={(e) => e.preventDefault()}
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
