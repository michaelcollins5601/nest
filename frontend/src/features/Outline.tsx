import InlineNote from './InlineNote'
import {
  useState,
  useRef,
  useLayoutEffect,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  GripVertical,
  CornerDownLeft,
  Plus,
} from 'lucide-react'
import { useNest, type ID, type Item } from '../shared'

export function Outline({ rail = false }: { rail?: boolean }) {
  const { state, parent, open, t, he, childrenOf, write } = useNest()
  const [expanded, expand] = useState<Set<string>>(() => new Set())
  const [edit, setEdit] = useState<ID>(null)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const saving = useRef(false)
  const autoOpen = new Set<string>()
  const index = new Map(state.items.map((x) => [x.id, x]))
  if (rail)
    for (
      let x = parent ? (index.get(parent)?.parent_id ?? null) : null;
      x;
      x = index.get(x)?.parent_id ?? null
    )
      autoOpen.add(x)
  const [closed, collapse] = useState(new Set<string>())
  useLayoutEffect(() => {
    if (rail && parent)
      document
        .getElementById('nav-' + parent)
        ?.scrollIntoView({ block: 'nearest' })
  }, [rail, parent])
  function toggle(id: string, show: boolean) {
    const a = new Set(expanded),
      c = new Set(closed)
    if (show) {
      a.add(id)
      c.delete(id)
    } else {
      a.delete(id)
      c.add(id)
    }
    expand(a)
    collapse(c)
  }
  const rows: { x: Item; depth: number; shown: boolean }[] = []
  const stack = childrenOf(rail ? null : parent)
    .map((x) => ({ x, depth: 0 }))
    .reverse()
  while (stack.length) {
    const { x, depth } = stack.pop()!
    const shown =
      expanded.has(x.id) || (autoOpen.has(x.id) && !closed.has(x.id))
    rows.push({ x, depth, shown })
    if (shown)
      stack.push(
        ...childrenOf(x.id)
          .map((child) => ({ x: child, depth: depth + 1 }))
          .reverse(),
      )
  }
  function rename(x: Item) {
    setName(x.name)
    setEdit(x.id)
  }
  const rowId = (id: string) => (rail ? 'nav-' : 'row-') + id
  function focusRow(id: string) {
    requestAnimationFrame(() => document.getElementById(rowId(id))?.focus())
  }
  async function save(x: Item) {
    if (saving.current) return false
    saving.current = true
    const clean = name.trim()
    const ok =
      !clean ||
      clean === x.name ||
      (await write('/items/' + x.id, { name: clean }, 'PATCH'))
    saving.current = false
    if (ok) setEdit(null)
    return !!ok
  }
  async function move(x: Item, p: ID, before: ID) {
    if (x.id === before || x.id === p) return
    if (
      await write('/items/' + x.id + '/move', {
        parent_id: p,
        before_id: before,
      })
    ) {
      if (p) toggle(p, true)
      focusRow(x.id)
    }
  }
  async function keys(e: KeyboardEvent<HTMLInputElement>, x: Item) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setEdit(null)
      focusRow(x.id)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (await save(x)) focusRow(x.id)
      return
    }
    if (e.key !== 'Tab') return
    const above = e.shiftKey
    const siblings = childrenOf(x.parent_id)
    const prev = siblings[siblings.indexOf(x) - 1]
    const host = x.parent_id ? index.get(x.parent_id) : undefined
    if ((above && !host) || (!above && !prev)) return
    e.preventDefault()
    if (!(await save(x))) return
    if (above && host) {
      const list = childrenOf(host.parent_id)
      await move(x, host.parent_id, list[list.indexOf(host) + 1]?.id ?? null)
    } else await move(x, prev.id, null)
  }
  function placement(e: DragEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientY - box.top) / box.height
    return ratio < 0.24 ? 'before' : ratio > 0.76 ? 'after' : 'inside'
  }
  return (
    <div
      className={rail ? 'navtree' : 'nest-outline'}
      onDragEnd={() => setTarget('')}
    >
      {rows.map(({ x, depth, shown }) => {
        const count = childrenOf(x.id).length
        const Arrow = shown ? ChevronDown : he ? ChevronLeft : ChevronRight
        const Glyph = count ? Folder : FileText
        return (
          <div
            className={
              'tree-row ' +
              (rail && x.id === parent ? 'selected ' : '') +
              (target.startsWith(x.id) ? target.slice(x.id.length) : '')
            }
            data-item={x.id}
            data-depth={depth}
            key={x.id}
            style={{
              marginInlineStart: Math.min(depth * 16, rail ? 62 : 125),
              paddingInlineStart: 5,
            }}
            draggable={!edit}
            onDragStart={(e) => {
              if (e.currentTarget.querySelector('.note-editor')) {
                e.preventDefault()
                return
              }
              e.dataTransfer.setData('application/x-nest', x.id)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-nest')) {
                e.preventDefault()
                setTarget(x.id + placement(e))
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setTarget('')
            }}
            onDrop={(e) => {
              e.preventDefault()
              setTarget('')
              const item = index.get(
                e.dataTransfer.getData('application/x-nest'),
              )
              if (!item) return
              const pos = placement(e),
                list = childrenOf(x.parent_id)
              void move(
                item,
                pos === 'inside' ? x.id : x.parent_id,
                pos === 'inside'
                  ? null
                  : pos === 'before'
                    ? x.id
                    : (list[list.indexOf(x) + 1]?.id ?? null),
              )
            }}
          >
            {!rail && <GripVertical size={15} className="handle" />}
            {count ? (
              <button
                className="disclose"
                aria-expanded={shown}
                aria-label={
                  t('הרחבה או כיווץ ', 'Expand or collapse ') + x.name
                }
                onClick={() => toggle(x.id, !shown)}
              >
                <Arrow size={16} />
              </button>
            ) : (
              <span className="disclose" />
            )}
            {edit === x.id ? (
              <input
                aria-label={t('שינוי שם ', 'Rename ') + x.name}
                dir="auto"
                placeholder=" "
                className="input rename"
                autoFocus
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => void save(x)}
                onKeyDown={(e) => void keys(e, x)}
              />
            ) : (
              <div className="outline-entry">
                <button
                  id={rowId(x.id)}
                  title={rail ? x.name : undefined}
                  className="tree-name"
                  data-id={x.id}
                  onClick={() => open(x.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'F2') {
                      e.preventDefault()
                      rename(x)
                    }
                  }}
                >
                  {x.icon ? (
                    <bdi className="custom-symbol" aria-hidden="true">
                      {x.icon}
                    </bdi>
                  ) : (
                    <Glyph size={rail ? 17 : 19} />
                  )}
                  <span className="name-copy">
                    <bdi>{x.name}</bdi>
                  </span>
                </button>
                {!rail && x.note && <InlineNote item={x} />}
              </div>
            )}
            {!rail && !!count && <small>{count}</small>}
          </div>
        )
      })}
    </div>
  )
}
export type Lane = { field_id?: string; option_id?: string | null }
export type CaptureDraft = {
  text: string
  lane: Lane
  failed: string
  retry: { name: string; id: string } | null
}
export function Composer({
  drafts,
  table,
  lane,
  cancel,
  actions,
}: {
  drafts: Map<ID, CaptureDraft>
  table: boolean
  lane: Lane
  cancel: () => void
  actions: () => void
}) {
  const { state, parent, t, write, items } = useNest()
  // Persist between branch visits without writing unfinished items to SQLite.
  const cached = drafts.get(parent)
  const [draft, setDraft] = useState(cached?.text ?? '')
  const id = useRef(cached?.retry ?? null)
  const input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(cached?.failed ?? '')
  useLayoutEffect(() => {
    if (draft || failed)
      drafts.set(parent, { text: draft, lane, failed, retry: id.current })
    else drafts.delete(parent)
  }, [draft, failed, lane, parent, drafts])
  const [showHint, setShowHint] = useState(false)
  const label = state.fields
    .find((f) => f.id === lane.field_id)
    ?.options.find((o) => o.id === lane.option_id)?.label
  async function commit() {
    const name = draft.trim()
    if (!name) {
      setDraft('')
      setShowHint(true)
      input.current?.focus()
      return
    }
    const token =
      id.current?.name === name ? id.current.id : crypto.randomUUID()
    id.current = null
    setDraft('')
    input.current?.focus()
    const result = await write('/items', {
      id: token,
      parent_id: parent,
      name,
      ...lane,
    })
    if (result) {
      if (document.activeElement === input.current)
        input.current?.scrollIntoView({ block: 'nearest' })
      setFailed((d) => (d === name ? '' : d))
    } else {
      id.current = { name, id: token }
      setDraft((d) => {
        return d || name
      })
      setFailed(name)
    }
  }
  return (
    <div className="capture">
      <div className="compose">
        <button
          type="button"
          className="icon compose-plus"
          aria-label={t('הוספת פריט לפי שם', 'Add item by name')}
          onClick={commit}
        >
          <Plus size={19} />
        </button>
        {label && (
          <bdi className="tag" id="composer-lane" title={label}>
            {label}
          </bdi>
        )}
        <input
          id="composer"
          ref={input}
          dir="auto"
          autoFocus={!items.length || lane.field_id !== undefined}
          value={draft}
          onChange={(e) => {
            setShowHint(false)
            setDraft(e.target.value)
          }}
          onBlur={() => setShowHint(false)}
          placeholder={
            showHint
              ? t('יש להקליד שם לפני ההוספה', 'Enter a name to add an item')
              : t('שם הפריט הבא', 'Next item name')
          }
          aria-label={t('שם הפריט', 'Item name')}
          aria-describedby={label ? 'composer-lane' : undefined}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              void commit()
            }
            if (e.key === 'Escape') {
              drafts.delete(parent)
              setDraft('')
              cancel()
              e.currentTarget.blur()
            }
            if (e.key === '/' && !draft) {
              e.preventDefault()
              actions()
            }
          }}
        />
        <button
          type="button"
          className={table ? 'btn primary' : 'icon'}
          disabled={!draft.trim()}
          aria-label={table ? undefined : t('הוספה', 'Add')}
          onClick={commit}
        >
          {table ? t('הוספת פריט', 'Add item') : <CornerDownLeft size={18} />}
        </button>
      </div>
      {failed && failed !== draft && (
        <button
          className="btn recover-draft"
          title={failed}
          onClick={() => {
            setDraft(failed)
            setFailed(draft)
            input.current?.focus()
          }}
        >
          {t('שחזור טיוטה', 'Recover draft')} · <bdi>{failed}</bdi>
        </button>
      )}
    </div>
  )
}
