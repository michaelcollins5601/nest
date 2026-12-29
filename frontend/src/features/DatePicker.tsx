import {
  useState,
  useRef,
  useId,
  useLayoutEffect,
  type KeyboardEvent,
} from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useNest } from '../shared'

export const iso = (date: Date) =>
  [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
function offset(date: Date, amount: number) {
  const next = new Date(date)
  next.setDate(1)
  next.setMonth(next.getMonth() + amount)
  return next
}
export default function DatePicker({
  value,
  onChange,
  label,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  disabled?: boolean
}) {
  const { he, t } = useNest()
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const calendar = useRef<HTMLDivElement>(null)
  const today = new Date()
  const initial = value ? new Date(value + 'T12:00:00') : today
  const [month, setMonth] = useState(() => offset(initial, 0))
  const [cursor, setCursor] = useState(iso(initial))
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    if (!open) return
    const pop = calendar.current!
    const button = trigger.current!
    function position() {
      const r = button.getBoundingClientRect()
      const x = he ? r.right - pop.offsetWidth : r.left
      const y =
        r.bottom + pop.offsetHeight + 14 > innerHeight
          ? r.top - pop.offsetHeight - 6
          : r.bottom + 6
      pop.style.left =
        Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, x)) + 'px'
      pop.style.top =
        Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, y)) + 'px'
    }
    position()
    pop
      .querySelector<HTMLButtonElement>('[tabindex="0"]')
      ?.focus({ preventScroll: true })
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open, he])
  const start = month.getDay()
  const Prev = he ? ChevronRight : ChevronLeft,
    Next = he ? ChevronLeft : ChevronRight
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(month)
    d.setDate(i - start + 1)
    return d
  })
  function choose(next: string) {
    calendar.current?.hidePopover()
    trigger.current?.focus()
    onChange(next)
  }
  function navigate(date: Date, focus = false) {
    if (date.getFullYear() < 1 || date.getFullYear() > 9999) return
    setCursor(iso(date))
    setMonth(offset(date, 0))
    if (focus)
      requestAnimationFrame(() =>
        calendar.current
          ?.querySelector<HTMLButtonElement>('[data-day="' + iso(date) + '"]')
          ?.focus(),
      )
  }
  function arrow(e: KeyboardEvent, date: Date) {
    const delta: Record<string, number> = {
      ArrowRight: he ? -1 : 1,
      ArrowLeft: he ? 1 : -1,
      ArrowUp: -7,
      ArrowDown: 7,
    }
    if (!(e.key in delta)) return
    e.preventDefault()
    const target = new Date(date)
    target.setDate(date.getDate() + delta[e.key])
    navigate(target, true)
  }
  return (
    <div className="date-picker">
      <button
        ref={trigger}
        aria-label={label}
        type="button"
        className="date-trigger"
        disabled={disabled}
        popoverTarget={id}
        onClick={() => navigate(initial)}
      >
        <CalendarDays size={16} />
        <bdi>
          {value
            ? initial.toLocaleDateString('en-GB')
            : t('בחירת תאריך', 'Set date')}
        </bdi>
      </button>
      <div
        id={id}
        ref={calendar}
        className="calendar"
        popover="auto"
        role="dialog"
        aria-label={label}
        onToggle={(e) => setOpen(e.currentTarget.matches(':popover-open'))}
      >
        <div className="cal-head">
          <button
            type="button"
            className="icon"
            aria-label={t('חודש קודם', 'Previous month')}
            onClick={() => navigate(offset(month, -1))}
          >
            <Prev size={17} />
          </button>
          <strong aria-live="polite">
            {month.toLocaleDateString(he ? 'he-IL' : 'en-US', {
              month: 'long',
              year: 'numeric',
            })}
          </strong>
          <button
            type="button"
            className="icon"
            aria-label={t('חודש הבא', 'Next month')}
            onClick={() => navigate(offset(month, 1))}
          >
            <Next size={17} />
          </button>
        </div>
        <div className="cal-grid">
          {(he
            ? ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
            : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
          ).map((d) => (
            <span key={d}>{d}</span>
          ))}
          {days.map((d) => (
            <button
              key={iso(d)}
              type="button"
              aria-label={iso(d)}
              data-day={iso(d)}
              tabIndex={cursor === iso(d) ? 0 : -1}
              aria-pressed={value === iso(d)}
              className={d.getMonth() === month.getMonth() ? '' : 'outside'}
              aria-current={iso(today) === iso(d) ? 'date' : undefined}
              disabled={d.getFullYear() < 1 || d.getFullYear() > 9999}
              onClick={() => choose(iso(d))}
              onKeyDown={(e) => arrow(e, d)}
            >
              {d.getDate()}
            </button>
          ))}
        </div>
        <div className="cal-foot">
          <button type="button" onClick={() => choose(iso(today))}>
            {t('היום', 'Today')}
          </button>
          <button type="button" onClick={() => choose('')}>
            {t('ניקוי', 'Clear')}
          </button>
        </div>
      </div>
    </div>
  )
}
