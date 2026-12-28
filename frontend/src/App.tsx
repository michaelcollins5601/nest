import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Folder,
  Layers,
  LayoutGrid,
  List,
  Columns3,
  Table2,
  Plus,
  Settings as Gear,
  PanelRight,
  Trash2,
  X,
  CornerDownRight,
  CornerUpLeft,
  Search,
  RotateCcw,
} from 'lucide-react'
import { useServer } from './api'
import {
  Workspace,
  useNest,
  type Field,
  type Item,
  type ID,
  type View,
} from './shared'
import { Settings, useSettings } from './Settings'
import { Composer, Outline, type Lane } from './features/Outline'
import FieldEditor from './features/FieldEditor'
import Board from './features/Board'
import Table from './features/Table'
type Popup =
  | 'settings'
  | 'trash'
  | 'search'
  | 'actions'
  | { field: Field | undefined }
  | { item: Item }
const locationID = () =>
  location.pathname.match(/^\/items\/([a-f0-9-]+)$/)?.[1] ?? null
const compact = () => matchMedia('(max-width:899px)').matches
function Modal({
  children,
  close,
}: {
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useNest()
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLInputElement>(
      'input[type="text"],input:not([type])',
    )?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <button
          className="icon close"
          aria-label={t('סגירה', 'Close')}
          onClick={close}
        >
          <X size={18} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function ItemMenu({
  x,
  close,
  paths,
}: {
  x: Item
  close: () => void
  paths: Map<string, string>
}) {
  const { t, state, write, childrenOf, parent, open } = useNest()
  const [name, rename] = useState(x.name)
  const [target, setTarget] = useState(x.parent_id ?? '')
  const siblings = childrenOf(x.parent_id),
    i = siblings.findIndex((y) => y.id === x.id)
  const host = state.items.find((y) => y.id === x.parent_id)
  const blocked = new Set([x.id])
  for (const id of blocked)
    for (const child of childrenOf(id)) blocked.add(child.id)
  async function act(action: string, body: unknown, method = 'POST') {
    if (await write('/items/' + x.id + action, body, method)) {
      if (action === '/trash' && parent === x.id) open(x.parent_id)
      close()
    }
  }
  const move = (p: ID, before: ID = null) =>
    act('/move', { parent_id: p, before_id: before })
  const old = state.fields.filter(
    (f) =>
      (f.archived || f.owner_id !== x.parent_id) &&
      x.values[f.id] !== undefined,
  )
  return (
    <div className="item-menu">
      <h2>{t('פרטי פריט', 'Item details')}</h2>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) void act('', { name }, 'PATCH')
        }}
      >
        <input
          className="input grow"
          dir="auto"
          aria-label={t('שם', 'Name')}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button className="btn primary" disabled={!name.trim()}>
          {t('שמירה', 'Save')}
        </button>
      </form>
      <h3>{t('העברה אל', 'Move to')}</h3>
      <div className="flex gap-2">
        <select
          className="input grow"
          aria-label={t('יעד', 'Destination')}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">{t('המרחב שלי', 'My workspace')}</option>
          {[...paths]
            .filter(([id]) => !blocked.has(id))
            .map(([id, path]) => (
              <option key={id} value={id}>
                {path}
              </option>
            ))}
        </select>
        <button
          className="btn"
          disabled={target === (x.parent_id ?? '')}
          onClick={() => move(target || null)}
        >
          {t('העברה', 'Move')}
        </button>
      </div>
      <div className="arrange">
        <button
          className="btn"
          disabled={i <= 0}
          onClick={() => move(x.parent_id, siblings[i - 1].id)}
        >
          <ArrowUp size={16} />
          {t('למעלה', 'Up')}
        </button>
        <button
          className="btn"
          disabled={i === siblings.length - 1}
          onClick={() => move(x.parent_id, siblings[i + 2]?.id ?? null)}
        >
          <ArrowDown size={16} />
          {t('למטה', 'Down')}
        </button>
        <button
          className="btn"
          disabled={i <= 0}
          onClick={() => move(siblings[i - 1].id)}
        >
          <CornerDownRight size={16} />
          {t('הזחה פנימה', 'Indent')}
        </button>
        <button
          className="btn"
          disabled={!host}
          onClick={() =>
            host &&
            move(
              host.parent_id,
              childrenOf(host.parent_id)[
                childrenOf(host.parent_id).indexOf(host) + 1
              ]?.id ?? null,
            )
          }
        >
          <CornerUpLeft size={16} />
          {t('הזחה החוצה', 'Outdent')}
        </button>
      </div>
      {!!old.length && <h3>{t('שדות קודמים', 'Previous fields')}</h3>}
      {old.map((f) => (
        <p key={f.id}>
          {f.label} ·{' '}
          {f.options.find((o) => o.id === x.values[f.id])?.label ??
            String(x.values[f.id])}
        </p>
      ))}
      <button className="btn danger" onClick={() => act('/trash', {})}>
        <Trash2 size={16} />
        {t('העברה לסל המחזור', 'Move to trash')}
      </button>
    </div>
  )
}
export default function App() {
  const { state, error, setError, write, busy, refresh } = useServer()
  const prefs = useSettings(),
    he = prefs.lang === 'he',
    t = (a: string, b: string) => (he ? a : b)
  const [route, navigate] = useState<ID>(locationID)
  const [rail, setRail] = useState(() => !compact())
  const [popup, show] = useState<Popup | null>(null)
  const [query, search] = useState('')
  const [lane, setLane] = useState<Lane | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const close = () => show(null)
  const home = t('המרחב שלי', 'My workspace')
  const raw = new Map<ID, Item[]>(),
    index = new Map<string, Item>()
  for (const x of state?.items || []) {
    index.set(x.id, x)
    if (x.trashed_at) continue
    if (!raw.has(x.parent_id)) raw.set(x.parent_id, [])
    raw.get(x.parent_id)!.push(x)
  }
  const childrenOf = (id: ID) => raw.get(id) || []
  for (const list of raw.values()) list.sort((a, b) => a.position - b.position)
  const paths = new Map<string, string>()
  for (const root of childrenOf(null)) paths.set(root.id, root.name)
  for (const [id, path] of paths)
    for (const item of childrenOf(id))
      paths.set(item.id, path + ' / ' + item.name)
  const parent = route && paths.has(route) ? route : null
  const trail: Item[] = []
  for (let id = parent; id; id = index.get(id)?.parent_id ?? null)
    trail.unshift(index.get(id)!)
  const current = trail.at(-1)
  const view = state?.views[parent ?? 'root'] || 'list'
  const title = current?.name ?? home
  useEffect(() => {
    document.title = title + ' · Nest'
  }, [title])
  useEffect(() => {
    function back() {
      navigate(locationID())
      setDismissed(false)
      show(null)
      setLane(null)
      requestAnimationFrame(() => {
        document
          .getElementById(history.state?.focus)
          ?.focus({ preventScroll: true })
        window.scrollTo(0, history.state?.top || 0)
      })
    }
    function keys(e: KeyboardEvent) {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        search('')
        show('search')
      }
      if (e.key === 'Escape' && compact()) setRail(false)
    }
    const media = matchMedia('(max-width:899px)')
    const resize = () => setRail(!compact())
    media.addEventListener('change', resize)
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', keys)
      media.removeEventListener('change', resize)
    }
  }, [])
  function open(id: ID) {
    close()
    if (compact()) setRail(false)
    if (id === route) return
    history.replaceState(
      { focus: document.activeElement?.id, top: scrollY },
      '',
    )
    history.pushState({}, '', id ? '/items/' + id : '/')
    setLane(null)
    navigate(id)
    setDismissed(false)
    window.scrollTo(0, 0)
  }
  function add(field_id?: string, option_id?: ID) {
    setDismissed(false)
    setLane({ field_id, option_id })
    requestAnimationFrame(() => {
      const el = document.getElementById('composer')
      el?.focus()
      el?.scrollIntoView({ block: 'nearest' })
    })
  }
  async function switchView(kind: View) {
    close()
    setDismissed(false)
    if (
      view !== kind &&
      (await write('/views/' + (parent ?? 'root'), { kind }, 'PUT'))
    )
      setLane(null)
  }
  const warning = error && (
    <div className="warning" role="alert">
      {error === 'offline'
        ? t(
            'אין חיבור לשרת המקומי. בדקו את השרת ונסו שוב.',
            'Local server unavailable. Check the server and retry.',
          )
        : error === 'conflict'
          ? t(
              'המידע השתנה בחלון אחר. בדקו את העדכון ונסו שוב.',
              'Workspace changed elsewhere. Review and try again.',
            )
          : error === 'uncertain'
            ? t(
                'המידע נטען מחדש. בדקו את השינוי לפני ניסיון נוסף.',
                'Reloaded workspace. Check the change before retrying.',
              )
            : error}
      <button
        className="icon"
        aria-label={t('רענון', 'Refresh')}
        onClick={async () => {
          if (await refresh()) setError('')
        }}
      >
        <RotateCcw size={17} />
      </button>
      <button
        className="icon"
        aria-label={t('סגירה', 'Dismiss')}
        onClick={() => setError('')}
      >
        <X size={16} />
      </button>
    </div>
  )
  if (!state)
    return (
      <div className="loading">
        {warning || (
          <button className="btn" onClick={refresh}>
            {t('טעינה מחדש', 'Reload')}
          </button>
        )}
      </div>
    )
  const fields = state.fields.filter(
    (f) => f.owner_id === parent && !f.archived,
  )
  const menu = (item: Item) => show({ item }),
    editField = (field?: Field) => show({ field })
  const trash = state.items.filter((x) => x.trashed_at)
  const Next = he ? ChevronLeft : ChevronRight
  const tabs = (
    [
      ['list', List, t('רשימה', 'List')],
      ['table', Table2, t('טבלה', 'Table')],
      ['board', Columns3, t('לוח', 'Board')],
    ] as const
  ).map(([key, Icon, label]) => (
    <button
      key={key}
      data-view={key}
      aria-pressed={view === key}
      onClick={() => switchView(key)}
    >
      <Icon size={18} />
      {label}
    </button>
  ))
  const composer = (
    <Composer
      lane={lane ?? {}}
      cancel={() => {
        setLane(null)
        setDismissed(true)
      }}
      actions={() => show('actions')}
    />
  )
  return (
    <Workspace.Provider
      value={{
        state,
        parent,
        t,
        he,
        write,
        busy,
        items: childrenOf(parent),
        childrenOf,
        fields,
        open,
        add,
        menu,
        editField,
      }}
    >
      <div className="shell">
        {rail && (
          <>
            <button
              className="scrim"
              aria-label={t('סגירת תפריט', 'Close sidebar')}
              onClick={() => setRail(false)}
            />
            <aside>
              <div className="brand">
                <button onClick={() => open(null)}>
                  <span className="mark">
                    <Layers size={24} />
                  </span>
                  Nest
                </button>
                <button
                  className="icon"
                  aria-label={t('הסתרת סרגל', 'Hide sidebar')}
                  onClick={() => setRail(false)}
                >
                  <PanelRight size={18} />
                </button>
              </div>
              <button
                className="quick"
                onClick={() => {
                  search('')
                  show('search')
                }}
              >
                <Search size={17} />
                {t('חיפוש', 'Search')}
                <kbd>⌘ K</kbd>
              </button>
              <div className="space-name">
                <button onClick={() => open(null)}>
                  <LayoutGrid size={17} />
                  {home}
                </button>
                <button
                  className="icon"
                  aria-label={t('פריט ראשי חדש', 'New root item')}
                  onClick={() => {
                    open(null)
                    add()
                  }}
                >
                  <Plus size={19} />
                </button>
              </div>
              <Outline rail />
              <div className="foot">
                <button onClick={() => show('trash')}>
                  <Trash2 size={17} />
                  {t('סל מחזור', 'Trash')}
                  {!!trash.length && (
                    <span aria-hidden="true">{trash.length}</span>
                  )}
                </button>
                <button onClick={() => show('settings')}>
                  <Gear size={18} />
                  {t('הגדרות', 'Settings')}
                </button>
              </div>
            </aside>
          </>
        )}
        <main>
          <nav>
            {!rail && (
              <button
                aria-label={t('הצגת סרגל', 'Show sidebar')}
                className="icon"
                onClick={() => setRail(true)}
              >
                <PanelRight size={19} />
              </button>
            )}
            <button onClick={() => open(null)}>{home}</button>
            {trail.map((x) => (
              <span key={x.id}>
                <Next size={14} />
                <button onClick={() => open(x.id)}>
                  <bdi>{x.name}</bdi>
                </button>
              </span>
            ))}
            <button
              className="icon gear"
              onClick={() => show('settings')}
              aria-label={t('מראה ושפה', 'Appearance and language')}
            >
              <Gear size={18} />
            </button>
          </nav>
          {!popup && warning}
          <div className="heading">
            <span className="emblem">{current ? <Folder /> : <Layers />}</span>
            <h1 dir="auto">{title}</h1>
            {current && (
              <button
                className="icon"
                aria-label={t('עריכה', 'Edit')}
                onClick={() => menu(current)}
              >
                <Ellipsis />
              </button>
            )}
            <button
              className="btn primary new"
              data-testid="new"
              onClick={() => add()}
            >
              <Plus size={19} />
              {t('פריט חדש', 'New item')}
            </button>
          </div>
          <div className="tabs">{tabs}</div>
          <div key={parent ?? 'root'} className="surface">
            {view === 'board' && lane && composer}
            {view === 'list' ? (
              <Outline />
            ) : view === 'table' ? (
              <Table />
            ) : (
              <Board />
            )}
            {(view === 'list' || (view === 'table' && lane)) &&
              (dismissed ? (
                <button className="btn" onClick={() => add()}>
                  <Plus size={16} />
                  {t('הוספה', 'Add')}
                </button>
              ) : (
                composer
              ))}
          </div>
        </main>
      </div>
      {popup && (
        <Modal close={close}>
          {warning}
          {popup === 'settings' ? (
            <Settings prefs={prefs} />
          ) : popup === 'actions' ? (
            <>
              <h2>{t('פעולות', 'Actions')}</h2>
              <div className="tabs">{tabs}</div>
              <button className="btn" onClick={() => editField()}>
                <Plus size={16} />
                {t('הוספת שדה', 'Add field')}
              </button>
            </>
          ) : popup === 'search' ? (
            <>
              <h2>{t('חיפוש', 'Search')}</h2>
              <input
                className="input w-full"
                dir="auto"
                value={query}
                placeholder={t('חיפוש לפי שם', 'Search by name')}
                onChange={(e) => search(e.target.value)}
              />
              {[...paths]
                .filter(([id]) =>
                  index
                    .get(id)!
                    .name.toLowerCase()
                    .includes(query.trim().toLowerCase()),
                )
                .map(([id, path]) => (
                  <button key={id} className="result" onClick={() => open(id)}>
                    <bdi>{path}</bdi>
                  </button>
                ))}
            </>
          ) : popup === 'trash' ? (
            <>
              <h2>{t('סל מחזור', 'Trash')}</h2>
              {!trash.length && <p>{t('סל המחזור ריק', 'Trash is empty')}</p>}
              {trash.map((x) => (
                <div className="trashrow" key={x.id}>
                  <bdi>{x.name}</bdi>
                  {x.parent_id && !paths.has(x.parent_id) ? (
                    <small>
                      {t('יש לשחזר קודם את פריט האב', 'Restore parent first')}
                    </small>
                  ) : (
                    <button
                      className="btn"
                      onClick={async () => {
                        if (await write('/items/' + x.id + '/restore', {}))
                          close()
                      }}
                    >
                      {t('שחזור', 'Restore')}
                    </button>
                  )}
                </div>
              ))}
            </>
          ) : 'field' in popup ? (
            <FieldEditor field={popup.field} close={close} />
          ) : (
            <ItemMenu x={popup.item} close={close} paths={paths} />
          )}
        </Modal>
      )}
    </Workspace.Provider>
  )
}
