import ItemMenu from './features/ItemMenu'
import SearchPanel from './features/Search'
import {
  useState,
  useLayoutEffect,
  useEffect,
  useRef,
  type ReactNode,
} from 'react'
import {
  ListFilter,
  Images,
  Undo2,
  Redo2,
  ChevronLeft,
  ChevronRight,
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
import Gallery from './features/Gallery'
import SmartView from './features/SmartView'
type Popup =
  | 'settings'
  | 'trash'
  | 'search'
  | 'actions'
  | { field: Field | undefined }
  | { item: Item }
const locationID = () =>
  location.pathname.match(/^\/smart\/[a-z0-9-]+$/)
    ? 'smart:' + location.pathname.slice(7)
    : (location.pathname.match(/^\/items\/([a-f0-9-]+)$/)?.[1] ?? null)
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
  useLayoutEffect(() => {
    const previous = document.activeElement
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLInputElement>(
      'input[type="text"],input:not([type])',
    )?.focus()
    return () => {
      d.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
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
export default function App() {
  const { state, error, setError, write, busy, refresh } = useServer()
  const prefs = useSettings(),
    he = prefs.lang === 'he',
    t = (a: string, b: string) => (he ? a : b)
  const [route, navigate] = useState<ID>(locationID)
  const [rail, setRail] = useState(() => !compact())
  const [popup, show] = useState<Popup | null>(null)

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
  const smartKey = route?.startsWith('smart:') ? route.slice(6) : null
  const parent = route && paths.has(route) ? route : null
  const trail: Item[] = []
  for (let id = parent; id; id = index.get(id)?.parent_id ?? null)
    trail.unshift(index.get(id)!)
  const current = trail.at(-1)
  const view = state?.views[parent ?? 'root'] || 'list'
  const title = smartKey
    ? (state?.smart_views.find((v) => v.id === smartKey)?.name ??
      t('תצוגות חכמות', 'Smart views'))
    : (current?.name ?? home)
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
      if (
        !document.querySelector('dialog[open]') &&
        e.key.toLowerCase() === 'k' &&
        (e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault()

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
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (
        popup ||
        busy ||
        !state ||
        event.isComposing ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey)
      )
        return
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest('input,textarea,select,dialog'))
      )
        return
      const k = event.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      event.preventDefault()
      const redo = k === 'y' || event.shiftKey
      if (redo ? state.can_redo : state.can_undo)
        void write(redo ? '/redo' : '/undo', {})
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [popup, busy, state, write])
  function open(id: ID) {
    close()
    if (compact()) setRail(false)
    if (id === route) return
    history.replaceState(
      { focus: document.activeElement?.id, top: scrollY },
      '',
    )
    history.pushState(
      {},
      '',
      id?.startsWith('smart:')
        ? '/smart/' + id.slice(6)
        : id
          ? '/items/' + id
          : '/',
    )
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
      (await write(
        '/views/' + (parent ?? 'root'),
        { kind, lang: prefs.lang },
        'PUT',
      ))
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
  function editFromContext(event: React.SyntheticEvent) {
    const el = event.target
    if (
      !(el instanceof Element) ||
      el.closest('input, textarea, select, a, [contenteditable]')
    )
      return
    const id = el.closest<HTMLElement>('[data-item]')?.dataset.item
    const item = id && index.get(id)
    if (!item) return
    event.preventDefault()
    menu(item)
  }
  const trash = state.items.filter((x) => x.trashed_at)
  const Next = he ? ChevronLeft : ChevronRight
  const tabs = (
    [
      ['list', List, t('רשימה', 'List')],
      ['table', Table2, t('טבלה', 'Table')],
      ['board', Columns3, t('לוח', 'Board')],
      ['gallery', Images, t('גלריה', 'Gallery')],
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
        paths,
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
      <div
        className="shell"
        onContextMenu={editFromContext}
        onKeyDown={(e) => {
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))
            editFromContext(e)
        }}
      >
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
                  show('search')
                }}
              >
                <Search size={17} />
                {t('חיפוש', 'Search')}
                <kbd>⌘ K</kbd>
              </button>
              <button
                className="smart-link"
                aria-pressed={!!smartKey}
                onClick={() => open('smart:today')}
              >
                <ListFilter size={17} />
                {t('תצוגות חכמות', 'Smart views')}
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
            <button className="workspace-home" onClick={() => open(null)}>
              {home}
            </button>
            {smartKey && (
              <>
                <Next size={16} />
                {t('תצוגות חכמות', 'Smart views')}
              </>
            )}
            {trail.map((x) => (
              <span key={x.id}>
                <Next size={14} />
                <button onClick={() => open(x.id)}>
                  <bdi>{x.name}</bdi>
                </button>
              </span>
            ))}
            <div className="history-actions">
              <button
                className="icon"
                title={t('ביטול פעולה', 'Undo')}
                aria-label={t('ביטול פעולה', 'Undo')}
                disabled={!state.can_undo || busy}
                onClick={() => write('/undo', {})}
              >
                <Undo2 size={18} />
              </button>
              <button
                className="icon"
                title={t('ביצוע חוזר', 'Redo')}
                aria-label={t('ביצוע חוזר', 'Redo')}
                disabled={!state.can_redo || busy}
                onClick={() => write('/redo', {})}
              >
                <Redo2 size={18} />
              </button>
            </div>
          </nav>
          {!popup && warning}
          {smartKey ? (
            <SmartView key={smartKey} viewKey={smartKey} />
          ) : (
            <>
              {' '}
              <div className="heading">
                <span className="emblem">
                  {current?.icon || (current ? <Folder /> : <Layers />)}
                </span>
                <h1 data-item={current?.id} dir="auto">
                  {current ? (
                    <button onClick={() => menu(current)}>{title}</button>
                  ) : (
                    title
                  )}
                </h1>
                <button
                  className="btn primary new"
                  data-testid="new"
                  onClick={() => add()}
                >
                  <Plus size={19} />
                  {t('פריט חדש', 'New item')}
                </button>
              </div>
              {current?.note && (
                <p className="page-note" dir="auto">
                  {current.note}
                </p>
              )}
              <div className="tabs">{tabs}</div>
              <div key={parent ?? 'root'} className="surface">
                {view === 'board' && lane && composer}
                {view === 'list' ? (
                  <Outline />
                ) : view === 'table' ? (
                  <Table />
                ) : view === 'gallery' ? (
                  <Gallery />
                ) : (
                  <Board />
                )}
                {(view === 'list' ||
                  ((view === 'table' || view === 'gallery') && lane)) &&
                  (dismissed ? (
                    <button className="btn" onClick={() => add()}>
                      <Plus size={16} />
                      {t('הוספה', 'Add')}
                    </button>
                  ) : (
                    composer
                  ))}
              </div>
            </>
          )}{' '}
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
            <SearchPanel />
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
