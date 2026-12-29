import { useLocalOrder, useReorder } from './features/reorder'
import { Pinned, PinButton, usePins } from './features/Pins'
import InlineNote from './features/InlineNote'
import ItemMenu from './features/ItemMenu'
import SearchPanel from './features/Search'
import FieldArchive from './features/FieldArchive'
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
  PanelLeft,
  Trash2,
  X,
  Search,
  RotateCcw,
} from 'lucide-react'
import { useServer } from './api'
import { historySwipes, pushPage } from './historySwipes'
import {
  Workspace,
  useNest,
  type CellValue,
  type Field,
  type Item,
  type ID,
  type View,
} from './shared'
import { Settings, useSettings } from './Settings'
import {
  Composer,
  Outline,
  type Lane,
  type CaptureDraft,
} from './features/Outline'
import FieldEditor from './features/FieldEditor'
import Collection from './features/Collection'
import ItemProgress from './features/ItemProgress'
import SmartView from './features/SmartView'
type Popup =
  | 'path'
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

function Trash({
  items,
  fields,
  close,
}: {
  items: Item[]
  fields: Field[]
  close: () => void
}) {
  const { t, paths, write } = useNest()
  const [showFields, setShowFields] = useState(false)
  return (
    <>
      <h2 id="modal-heading">{t('סל מחזור', 'Trash')}</h2>
      {(fields.length > 0 || showFields) && (
        <div className="seg trash-switch">
          <button
            aria-pressed={!showFields}
            onClick={() => setShowFields(false)}
          >
            {t('פריטים', 'Items')}{' '}
            <span aria-hidden="true">({items.length})</span>
          </button>
          <button aria-pressed={showFields} onClick={() => setShowFields(true)}>
            {t('שדות', 'Fields')}{' '}
            <span aria-hidden="true">({fields.length})</span>
          </button>
        </div>
      )}
      {showFields ? (
        <FieldArchive fields={fields} />
      ) : !items.length ? (
        <p>
          {fields.length
            ? t('אין פריטים בסל המחזור', 'No items in Trash')
            : t('סל המחזור ריק', 'Trash is empty')}
        </p>
      ) : (
        items.map((x) => (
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
                  if (await write('/items/' + x.id + '/restore', {})) close()
                }}
              >
                {t('שחזור', 'Restore')}
              </button>
            )}
          </div>
        ))
      )}
    </>
  )
}

function useCollectionView(initial: View | undefined) {
  const [selected, setSelected] = useState<View | null>(() => {
    const saved =
      sessionStorage.getItem('nest-view') ?? localStorage.getItem('nest-view')
    return saved === 'list' ||
      saved === 'table' ||
      saved === 'board' ||
      saved === 'gallery'
      ? saved
      : null
  })
  // Only the first snapshot seeds a tab. Navigation and background sync
  // must never replace the tab's choice with a collection's saved view.
  useLayoutEffect(() => {
    const kind = selected ?? initial
    if (!kind) return
    if (!selected) setSelected(kind)
    sessionStorage.setItem('nest-view', kind)
  }, [initial, selected])

  function select(kind: View) {
    setSelected(kind)
    localStorage.setItem('nest-view', kind)
  }
  return [selected ?? initial ?? 'list', select] as const
}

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
      aria-labelledby="modal-heading"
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
  const { state, error, setError, write, busy, refresh, external } = useServer()
  const pinState = usePins()
  const tabOrder = useLocalOrder('nest-tab-order', [
    'list',
    'table',
    'board',
    'gallery',
  ])
  const dragTab = useReorder('horizontal', tabOrder.current, tabOrder.save)
  const prefs = useSettings(),
    he = prefs.lang === 'he',
    t = (a: string, b: string) => (he ? a : b)
  const [route, navigate] = useState<ID>(locationID)
  const [rail, setRail] = useState<'fixed' | 'drawer' | null>(() =>
    compact() ? null : 'fixed',
  )
  const railOpener = useRef<HTMLButtonElement>(null)
  const railCloser = useRef<HTMLButtonElement>(null)
  function hideRail() {
    setRail(null)
    requestAnimationFrame(() =>
      railOpener.current?.focus({ preventScroll: true }),
    )
  }
  useLayoutEffect(() => {
    if (rail === 'drawer') railCloser.current?.focus({ preventScroll: true })
  }, [rail])
  const [popup, show] = useState<Popup | null>(null)

  const [drafts] = useState(() => new Map<ID, CaptureDraft>())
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
  const ownerKey = parent ?? 'root'
  const [view, selectView] = useCollectionView(
    state && (state.views[ownerKey] ?? 'list'),
  )
  const title = smartKey
    ? (state?.smart_views.find((v) => v.id === smartKey)?.name ??
      t('תצוגות חכמות', 'Smart views'))
    : (current?.name ?? home)
  useEffect(() => {
    document.title = title + ' · Nest'
  }, [title])
  useEffect(() => {
    function back() {
      const destination = locationID()
      navigate(destination)
      if (compact()) setRail(null)
      setDismissed(false)
      show(null)
      setLane(drafts.get(destination)?.lane ?? null)
      requestAnimationFrame(() => {
        document
          .getElementById(history.state?.focus)
          ?.focus({ preventScroll: true })
        if (history.state?.top != null) window.scrollTo(0, history.state.top)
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
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        compact() &&
        railCloser.current &&
        !railCloser.current.closest('[inert]') &&
        !document.querySelector('dialog[open], :popover-open')
      )
        hideRail()
    }
    const media = matchMedia('(max-width:899px)')
    const resize = () => setRail(compact() ? null : 'fixed')
    media.addEventListener('change', resize)
    resize()
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', keys)
      media.removeEventListener('change', resize)
    }
  }, [])
  async function changeHistory(redo: boolean) {
    if (
      external &&
      !window.confirm(
        t(
          'המרחב התעדכן בצ׳אט או בחלון אחר. להמשיך בשינוי ההיסטוריה המשותפת?',
          'Chat or another window updated this workspace. Continue with shared undo or redo?',
        ),
      )
    )
      return
    const saved = await write(redo ? '/redo' : '/undo', {})
    if (
      !saved ||
      locationID() !== parent ||
      sessionStorage.getItem('nest-view') !== view
    )
      return
    const previous = state?.views[ownerKey] ?? 'list'
    const next = saved.views[ownerKey] ?? 'list'
    if (previous === view && next !== previous) selectView(next)
  }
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
      if (redo ? state.can_redo : state.can_undo) changeHistory(redo)
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [popup, busy, state, write, external, he, parent, view])
  function open(id: ID) {
    close()
    if (compact()) setRail(null)
    if (id === route) return
    pushPage(
      id?.startsWith('smart:')
        ? '/smart/' + id.slice(6)
        : id
          ? '/items/' + id
          : '/',
    )
    setLane(drafts.get(id)?.lane ?? null)
    navigate(id)
    setDismissed(false)
    window.scrollTo(0, 0)
  }
  function add(field_id?: string, option_id?: CellValue) {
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
    if (view === kind) return
    selectView(kind)
    setLane(lane ?? (drafts.has(parent) ? {} : null))
    await write('/views/' + ownerKey, { kind, lang: prefs.lang }, 'PUT')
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
      {state && (
        <button
          className="icon"
          aria-label={t('סגירה', 'Dismiss')}
          onClick={() => setError('')}
        >
          <X size={16} />
        </button>
      )}
    </div>
  )
  if (!state)
    return (
      <div className="loading">
        {warning || (
          <p role="status">{t('טוען את המרחב…', 'Loading workspace…')}</p>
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
  const archived = state.fields.filter((field) => field.archived)
  const trashCount = trash.length + archived.length
  const Next = he ? ChevronLeft : ChevronRight
  const SidebarIcon = he ? PanelRight : PanelLeft
  const tabs = (
    [
      ['list', List, t('רשימה', 'List')],
      ['table', Table2, t('טבלה', 'Table')],
      ['board', Columns3, t('לוח', 'Board')],
      ['gallery', Images, t('גלריה', 'Gallery')],
    ] as const
  )
    .slice()
    .sort(
      ([a], [b]) => tabOrder.current.indexOf(a) - tabOrder.current.indexOf(b),
    )
    .map(([key, Icon, label]) => (
      <button
        key={key}
        data-view={key}
        {...dragTab(key, label)}
        aria-pressed={view === key}
        onClick={() => switchView(key)}
      >
        <Icon size={18} />
        {label}
      </button>
    ))
  const compose = (target: Lane, label?: string) =>
    dismissed ? (
      <button className="btn" onClick={() => add()}>
        <Plus size={16} />
        {t('הוספה', 'Add')}
      </button>
    ) : (
      <Composer
        drafts={drafts}
        table={view === 'table'}
        lane={target}
        label={label}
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
        ...pinState,
        state,
        paths,
        index,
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
        ref={historySwipes}
        onContextMenu={editFromContext}
        onKeyDown={(e) => {
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))
            editFromContext(e)
        }}
      >
        {rail === 'drawer' && (
          <button
            className="scrim"
            tabIndex={-1}
            aria-label={t('סגירת תפריט', 'Close sidebar')}
            onClick={hideRail}
          />
        )}
        <aside inert={!rail}>
          <div className="brand">
            <button onClick={() => open(null)}>
              <span className="mark">
                <Layers size={24} />
              </span>
              Nest
            </button>
            <button
              className="icon"
              ref={railCloser}
              aria-label={t('הסתרת סרגל', 'Hide sidebar')}
              onClick={hideRail}
            >
              <SidebarIcon size={18} />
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
          <Pinned index={index} route={route} />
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
              {!!trashCount && <span aria-hidden="true">{trashCount}</span>}
            </button>
            <button onClick={() => show('settings')}>
              <Gear size={18} />
              {t('הגדרות', 'Settings')}
            </button>
          </div>
        </aside>
        <main inert={rail === 'drawer'} aria-busy={busy}>
          <nav aria-label={t('נתיב ניווט', 'Breadcrumbs')}>
            {!rail && (
              <button
                aria-label={t('הצגת סרגל', 'Show sidebar')}
                ref={railOpener}
                className="icon"
                onClick={() => setRail(compact() ? 'drawer' : 'fixed')}
              >
                <SidebarIcon size={19} />
              </button>
            )}
            <button
              className="workspace-home"
              aria-label={home}
              title={home}
              onClick={() => open(null)}
            >
              <LayoutGrid size={17} />
              <span>{home}</span>
            </button>
            {smartKey && (
              <>
                <Next size={16} />
                {t('תצוגות חכמות', 'Smart views')}
              </>
            )}
            {trail.length > 2 && (
              <button
                className="icon"
                aria-label={t('הצגת נתיב מלא', 'Show full path')}
                title={t('הצגת נתיב מלא', 'Show full path')}
                onClick={() => show('path')}
              >
                <Ellipsis size={18} />
              </button>
            )}
            {trail.slice(-2).map((x) => (
              <span className="crumb" key={x.id}>
                <Next size={14} />
                <button
                  title={x.name}
                  aria-current={x === current ? 'page' : undefined}
                  onClick={() => open(x.id)}
                >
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
                onClick={() => changeHistory(false)}
              >
                <Undo2 size={18} />
              </button>
              <button
                className="icon"
                title={t('ביצוע חוזר', 'Redo')}
                aria-label={t('ביצוע חוזר', 'Redo')}
                disabled={!state.can_redo || busy}
                onClick={() => changeHistory(true)}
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
                {current && <PinButton id={current.id} name={current.name} />}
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
                <InlineNote
                  key={'note-' + current.id}
                  item={current}
                  className="page-note"
                />
              )}
              <Collection
                key={ownerKey}
                tabs={tabs}
                progress={<ItemProgress progress={current?.progress} />}
                view={view}
                lane={lane}
                compose={compose}
                regroup={() => setLane((previous) => previous && {})}
              />
            </>
          )}
        </main>
      </div>
      {popup && (
        <Modal close={close}>
          {warning}
          {popup === 'path' ? (
            <>
              <h2 id="modal-heading">{t('נתיב מלא', 'Full path')}</h2>
              {trail.map((x) => (
                <button
                  key={x.id}
                  className="result"
                  aria-current={x === current ? 'page' : undefined}
                  onClick={() => open(x.id)}
                >
                  <Folder size={17} />
                  <bdi>{x.name}</bdi>
                </button>
              ))}
            </>
          ) : popup === 'settings' ? (
            <Settings prefs={prefs} />
          ) : popup === 'actions' ? (
            <>
              <h2 id="modal-heading">{t('פעולות', 'Actions')}</h2>
              <div className="tabs">{tabs}</div>
              <button className="btn" onClick={() => editField()}>
                <Plus size={16} />
                {t('הוספת שדה', 'Add field')}
              </button>
            </>
          ) : popup === 'search' ? (
            <SearchPanel />
          ) : popup === 'trash' ? (
            <Trash items={trash} fields={archived} close={close} />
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
