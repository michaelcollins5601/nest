import { useLocalOrder, useReorder } from './reorder'
import QuickActions from './QuickActions'
import { PinButton } from './Pins'
import { useEffect, useState } from 'react'
import Select from './Select'
import {
  CalendarDays,
  CalendarCheck,
  Hourglass,
  Flame,
  Bookmark,
  ListFilter,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import {
  useNest,
  type Field,
  type Rule,
  type Preset,
  type Smart,
} from '../shared'
import './smart.css'

const presets = ['today', 'week', 'waiting', 'urgent'] as const
const byDate = (preset: Preset) => preset === 'today' || preset === 'week'
const choice = (f: Field) => ['select', 'status', 'multi'].includes(f.kind)
function defaults(preset: Preset, fields: Field[]): Rule {
  const active = fields.filter((f) => !f.archived)
  const due = active.some((f) => f.role === 'due')
  const pattern =
    preset === 'waiting'
      ? /^(waiting|on hold|ממתין|בהמתנה)$/i
      : /^(urgent|high|דחוף|גבוהה|גבוה)$/i
  const field_ids: string[] = [],
    option_ids: string[] = []
  for (const f of active) {
    if (byDate(preset)) {
      if (
        !due &&
        f.kind === 'date' &&
        /^(תאריך יעד|מועד הגשה|due|due date|deadline)$/i.test(f.label)
      )
        field_ids.push(f.id)
    } else if (choice(f)) {
      const options = f.options.filter(
        (o) => !o.archived && pattern.test(o.label),
      )
      if (options.length) {
        field_ids.push(f.id)
        option_ids.push(...options.map((o) => o.id))
      }
    }
  }
  return {
    preset,
    field_ids,
    option_ids,
    scope: null,
    auto_due: !field_ids.length,
    hide_done: true,
    week_start: 0,
    sort: 'date',
    group: 'parent',
  }
}

type Match = { id: string; date: string | null }
function useResults(rule: Rule, revision: number) {
  const [results, setResults] = useState<Match[] | null>()
  useEffect(() => {
    let timer: number, controller: AbortController
    function run() {
      controller?.abort()
      controller = new AbortController()
      const signal = controller.signal
      window.clearTimeout(timer)
      const midnight = new Date()
      midnight.setHours(24, 0, 0, 100)
      timer = window.setTimeout(run, midnight.getTime() - Date.now())
      setResults(undefined)
      fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
        signal,
      })
        .then(async (res) => (res.ok ? await res.json() : null))
        .then((data) => {
          if (!signal.aborted)
            setResults(data?.revision === revision ? data.matches : null)
        })
        .catch(() => {
          if (!signal.aborted) setResults(null)
        })
    }
    function resume() {
      if (!document.hidden) run()
    }
    run()
    document.addEventListener('visibilitychange', resume)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [rule, revision])
  return results
}

export default function SmartView({ viewKey }: { viewKey: string }) {
  const { state } = useNest()
  const saved = state.smart_views.find((s) => s.id === viewKey)
  const preset = presets.find((p) => p === viewKey) ?? 'today'
  return (
    <Perspective
      key={JSON.stringify(saved) ?? preset}
      saved={saved}
      preset={preset}
    />
  )
}

function Perspective({ saved, preset }: { saved?: Smart; preset: Preset }) {
  const { state, t, he, paths, open, write, busy } = useNest()
  const [rule, setRule] = useState(
    () => saved?.rule ?? defaults(preset, state.fields),
  )
  const [name, setName] = useState(saved?.name ?? '')
  const results = useResults(rule, state.revision)
  const date = byDate(rule.preset)
  const fields = state.fields.filter(
    (f) =>
      !f.archived &&
      (!f.owner_id || paths.has(f.owner_id)) &&
      (date ? f.kind === 'date' : choice(f)),
  )
  const auto = date && rule.auto_due && !rule.field_ids.length
  const ids = auto
    ? fields.filter((f) => f.role === 'due').map((f) => f.id)
    : rule.field_ids
  const mapped = date ? ids.length : rule.option_ids.length
  const [expanded, setExpanded] = useState(!mapped)
  const labels = {
    today: t('היום', 'Today'),
    week: t('השבוע', 'This week'),
    waiting: t('בהמתנה', 'Waiting'),
    urgent: t('דחוף', 'Urgent'),
  }
  const icons = {
    today: CalendarCheck,
    week: CalendarDays,
    waiting: Hourglass,
    urgent: Flame,
  }
  const shortcuts = [
    ...presets.map((id) => ({ id, name: labels[id], Icon: icons[id] })),
    ...state.smart_views.map(({ id, name }) => ({ id, name, Icon: Bookmark })),
  ]
  const tabs = useLocalOrder(
    'nest-smart-tabs',
    shortcuts.map((s) => s.id),
  )
  const dragTab = useReorder('grid', tabs.current, tabs.save)
  const path = (id: string | null) =>
    id
      ? (paths.get(id) ?? t('בסל המחזור', 'In trash'))
      : t('המרחב שלי', 'My workspace')
  const patch = (p: Partial<Rule>) => setRule({ ...rule, ...p })
  function toggle(id: string) {
    const list = date ? ids : rule.option_ids
    const next = list.includes(id)
      ? list.filter((v) => v !== id)
      : [...list, id]
    if (date) patch({ field_ids: next, auto_due: false })
    else
      patch({
        option_ids: next,
        field_ids: fields
          .filter((f) => f.options.some((o) => next.includes(o.id)))
          .map((f) => f.id),
      })
  }
  async function save() {
    const result = await write(
      saved ? '/smart/' + saved.id : '/smart',
      { name: name.trim(), rule },
      saved ? 'PUT' : 'POST',
    )
    const created = result?.smart_views.find(
      (v) => !state.smart_views.some((s) => s.id === v.id),
    )
    if (created) open('smart:' + created.id)
  }
  async function remove() {
    if (
      saved &&
      confirm(
        t(
          'למחוק את התצוגה? הפריטים יישארו במקומם.',
          'Delete this view? Original items will remain.',
        ),
      ) &&
      (await write('/smart/' + saved.id, {}, 'DELETE'))
    )
      open('smart:' + rule.preset)
  }
  const items = new Map(state.items.map((i) => [i.id, i]))
  const byOwner = new Map<string | null, Field[]>()
  for (const f of state.fields) {
    if (f.archived) continue
    if (!byOwner.has(f.owner_id)) byOwner.set(f.owner_id, [])
    byOwner.get(f.owner_id)!.push(f)
  }
  const groups = new Map<string | null, Match[]>()
  const matches = new Map(results?.map((row) => [row.id, row]))
  const order = useLocalOrder('nest-smart-order-' + (saved?.id ?? preset), [
    ...matches.keys(),
  ])
  const dragRow = useReorder(
    'vertical',
    order.current,
    order.save,
    '.smart-open',
  )
  for (const id of order.current) {
    const match = matches.get(id)!
    const key =
      rule.group === 'parent' ? (items.get(match.id)?.parent_id ?? null) : null
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(match)
  }
  const dragGroup = useReorder(
    'vertical',
    Array.from(groups.keys(), (key) => key ?? 'root'),
    (next) => {
      order.save(
        next.flatMap((key) =>
          groups.get(key === 'root' ? null : key)!.map((row) => row.id),
        ),
      )
    },
    '.source',
  )
  const locale = he ? 'he-IL' : 'en-US'
  return (
    <section className="smart">
      <div className="heading">
        <span className="emblem">
          <ListFilter />
        </span>
        <h1>
          <bdi>{saved?.name ?? labels[rule.preset]}</bdi>
        </h1>
        {saved && <PinButton id={'smart:' + saved.id} name={saved.name} />}
        <small aria-live="polite">{results?.length}</small>
      </div>
      <div className="smart-bar">
        {tabs.current.map((id) => {
          const { name, Icon } = shortcuts.find((s) => s.id === id)!
          return (
            <button
              key={id}
              className="btn"
              {...dragTab(id, name)}
              aria-pressed={id === (saved?.id ?? rule.preset)}
              onClick={() => open('smart:' + id)}
            >
              <Icon size={17} />
              <bdi>{name}</bdi>
            </button>
          )
        })}
      </div>
      <details
        className="rules"
        open={expanded}
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>
          <SlidersHorizontal size={16} />
          {t('סינון ושמירת תצוגה', 'Filters and save view')}
          <small>
            <bdi title={path(rule.scope)}>{path(rule.scope)}</bdi> · {mapped}{' '}
            {date ? t('שדות תאריך', 'date fields') : t('אפשרויות', 'options')}
          </small>
        </summary>
        <div className="smart-bar filters">
          <label>
            {t('בתוך', 'Scope')}
            <Select
              className="input"
              title={path(rule.scope)}
              value={rule.scope ?? ''}
              onChange={(e) => patch({ scope: e.target.value || null })}
            >
              <option value="">{path(null)}</option>
              {rule.scope && !paths.has(rule.scope) && (
                <option value={rule.scope} disabled>
                  {path(rule.scope)}
                </option>
              )}
              {Array.from(paths, ([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label>
            {t('מיון', 'Sort')}
            <Select
              className="input"
              value={order.manual ? 'manual' : rule.sort}
              onChange={(e) => {
                if (e.target.value === 'manual') order.save(order.current)
                else {
                  order.save([])
                  patch({ sort: e.target.value as Rule['sort'] })
                }
              }}
            >
              <option value="manual">{t('ידני', 'Manual')}</option>
              <option value="date">{t('תאריך', 'Date')}</option>
              <option value="name">{t('שם', 'Name')}</option>
            </Select>
          </label>
          {rule.preset === 'week' && (
            <label>
              {t('תחילת שבוע', 'Week starts')}
              <Select
                className="input"
                value={rule.week_start}
                onChange={(e) => patch({ week_start: Number(e.target.value) })}
              >
                {Array.from({ length: 7 }, (_, i) => (
                  <option key={i} value={i}>
                    {new Date(2024, 0, 7 + i).toLocaleDateString(locale, {
                      weekday: 'long',
                    })}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={rule.group === 'parent'}
              onChange={(e) =>
                patch({ group: e.target.checked ? 'parent' : 'none' })
              }
            />
            {t('קיבוץ לפי מקור', 'Group by source')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={rule.hide_done}
              onChange={(e) => patch({ hide_done: e.target.checked })}
            />
            {t('הסתרת פריטים שהושלמו', 'Hide completed')}
          </label>
        </div>
        <div className="mapping-title">
          <strong>
            {date
              ? t('שדות תאריך', 'Date fields')
              : t('אפשרויות לסינון', 'Match any option')}
          </strong>
          {date && (
            <button
              className="btn"
              aria-pressed={auto}
              onClick={() => patch({ field_ids: [], auto_due: true })}
            >
              {t('אוטומטי לפי תאריך יעד', 'Automatic due dates')}
            </button>
          )}
        </div>
        <div className="mapping">
          {!fields.length && (
            <p>
              {date
                ? t(
                    'הוסיפו שדה תאריך בטבלה כדי להתחיל',
                    'Add a date field in a table to get started',
                  )
                : t(
                    'הוסיפו שדה בחירה או סטטוס בטבלה',
                    'Add a choice or status field in a table',
                  )}
            </p>
          )}
          {fields.map((f) => (
            <div key={f.id}>
              {date ? (
                <label>
                  <input
                    type="checkbox"
                    checked={ids.includes(f.id)}
                    onChange={() => toggle(f.id)}
                  />
                  <FieldLabel source={path(f.owner_id)} label={f.label} />
                </label>
              ) : (
                <>
                  <small>
                    <FieldLabel source={path(f.owner_id)} label={f.label} />
                  </small>
                  <div className="smart-bar">
                    {f.options
                      .filter((o) => !o.archived)
                      .map((o) => (
                        <label key={o.id}>
                          <input
                            type="checkbox"
                            checked={rule.option_ids.includes(o.id)}
                            onChange={() => toggle(o.id)}
                          />
                          <bdi>{o.label}</bdi>
                        </label>
                      ))}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
        <form
          className="smart-bar"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <input
            className="input"
            aria-label={t('שם התצוגה', 'View name')}
            dir="auto"
            placeholder={t('שם התצוגה', 'View name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="btn primary"
            disabled={busy || !name.trim() || (!auto && !mapped)}
          >
            {saved
              ? t('עדכון תצוגה', 'Update view')
              : t('שמירת תצוגה', 'Save view')}
          </button>
          {saved && (
            <button
              className="icon"
              type="button"
              aria-label={t('מחיקת תצוגה', 'Delete view')}
              onClick={remove}
            >
              <Trash2 size={18} />
            </button>
          )}
        </form>
      </details>
      {results === null ? (
        <button className="btn" onClick={() => location.reload()}>
          {t('טעינת התצוגה נכשלה. רענון', 'Could not load results. Refresh')}
        </button>
      ) : results?.length === 0 ? (
        <p>
          {!mapped
            ? t(
                'בחרו שדות בסינון כדי לראות תוצאות',
                'Choose fields in filters to see results',
              )
            : t('אין פריטים שמתאימים לסינון', 'No matching items')}
        </p>
      ) : null}
      {Array.from(groups, ([key, rows]) => (
        <section key={key ?? 'root'} {...dragGroup(key ?? 'root', path(key))}>
          {rule.group === 'parent' && (
            <button className="source" onClick={() => open(key)}>
              {path(key)}
            </button>
          )}
          {rows.map(({ id, date }) => {
            const x = items.get(id)
            if (!x) return null
            return (
              <div
                className="smart-row"
                data-item={id}
                key={id}
                {...dragRow(id, x.name)}
              >
                <button className="smart-open" onClick={() => open(id)}>
                  <bdi>
                    {x.icon} {x.name}
                  </bdi>
                  {rule.group === 'none' && <small>{path(x.parent_id)}</small>}
                </button>
                <QuickActions
                  item={x}
                  fields={byOwner.get(x.parent_id) ?? []}
                  date={date}
                  dateIds={byDate(rule.preset) ? ids : null}
                />
                {date && (
                  <time dateTime={date}>
                    {new Date(date + 'T12:00').toLocaleDateString(locale, {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </time>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </section>
  )
}

function FieldLabel({ source, label }: { source: string; label: string }) {
  return (
    <span className="mapping-label" title={source + ' · ' + label}>
      <bdi>{source}</bdi> · <bdi>{label}</bdi>
    </span>
  )
}
