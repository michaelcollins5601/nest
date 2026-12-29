import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Plus, SlidersHorizontal } from 'lucide-react'
import { Workspace, useNest, type View } from '../shared'
import { useCollection, type Group } from './collectionModel'
import CollectionTools from './CollectionTools'
import { Outline, type Lane } from './Outline'
import Table from './Table'
import Gallery from './Gallery'
import Board from './Board'
import './collection.css'

export default function Collection({
  view,
  tabs,
  progress,
  lane,
  regroup,
  compose,
}: {
  view: View
  tabs: ReactNode
  progress: ReactNode
  lane: Lane | null
  regroup: () => void
  compose: (lane: Lane, label?: string) => ReactNode
}) {
  const ctx = useNest()
  const { add, t } = ctx
  const model = useCollection(view)
  const {
    group,
    groups,
    visibleFields,
    sorted,
    moveGroup,
    layout,
    match,
    rows,
  } = model
  const surface = useRef<HTMLDivElement>(null)
  const details = layout.details ?? 'inline'
  const inline = view === 'list' && details === 'inline'
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    if (!inline) return
    const el = surface.current!
    const resize = () => setWidth(el.clientWidth)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [inline])
  // Share slots across sections, even when some rows have missing values.
  const columns = inline
    ? visibleFields.filter((f) => rows.some((x) => x.values[f.id] != null))
    : []
  const budget = Math.min(width * 0.55, width - 280)
  const slots =
    columns.length * 128 <= budget
      ? columns.length
      : Math.max(0, Math.floor((budget - 44) / 128))
  const hidden = model.prefs.toolsHidden ?? true
  const label = hidden
    ? t('הצגת סרגל הכלים', 'Show toolbar') +
      (match ? t(' · סינון פעיל', ' · Filter active') : '')
    : t('הסתרת סרגל הכלים', 'Hide toolbar')
  const Chevron = hidden ? ChevronDown : ChevronUp
  const destination =
    lane?.field_id && lane.field_id === group?.id
      ? model.all.find(
          (g) => JSON.stringify(g.value) === JSON.stringify(lane.option_id),
        )
      : undefined
  const composer = compose(destination && lane ? lane : {}, destination?.label)
  const common = {
    ...ctx,
    visibleFields,
    sorted,
    moveGroup: group ? moveGroup : undefined,
  }
  function section(g: Group) {
    const addHere = () => add(group?.id, g.value)
    const contents =
      view === 'list' ? (
        <Outline details={details} columns={columns} slots={slots} />
      ) : view === 'table' ? (
        <Table composing={!!lane} />
      ) : (
        <Gallery />
      )
    return (
      <Workspace.Provider
        key={g.id}
        value={{ ...common, items: g.cards, add: group ? addHere : add }}
      >
        {group ? (
          <section
            className="collection-section"
            aria-label={g.label}
            data-collection-group={g.id}
          >
            <div className="collection-heading">
              <bdi>{g.label}</bdi>
              <small>{g.cards.length}</small>
              <button
                className="icon"
                onClick={addHere}
                aria-label={t('הוספה אל ', 'Add to ') + g.label}
              >
                <Plus size={16} />
              </button>
            </div>
            {contents}
          </section>
        ) : (
          contents
        )}
      </Workspace.Provider>
    )
  }
  return (
    <div
      ref={surface}
      className="surface"
      data-density={layout.density === 'default' ? undefined : layout.density}
      data-size={layout.size}
    >
      <div className="tabs">
        {tabs}
        <button
          type="button"
          className="tools-toggle"
          title={label}
          aria-label={label}
          aria-expanded={!hidden}
          aria-controls="collection-toolbar"
          data-filtered={hidden && !!match}
          onClick={() => model.update({ toolsHidden: !hidden })}
        >
          <SlidersHorizontal size={17} />
          <Chevron size={14} />
        </button>
      </div>
      {progress}
      <div id="collection-toolbar" hidden={hidden}>
        {!hidden && (
          <CollectionTools key={view} model={model} regroup={regroup} />
        )}
      </div>
      {view === 'board' && lane && composer}
      {match && !rows.length && (
        <div className="no-matches" role="status">
          {t('אין פריטים מתאימים', 'No matching items')}
          <button
            className="btn"
            onClick={() => model.update({ filter: undefined })}
          >
            {t('ניקוי סינון', 'Clear filter')}
          </button>
        </div>
      )}
      {view === 'board' ? (
        <Workspace.Provider value={{ ...common, items: rows }}>
          <Board key={group?.id ?? 'all'} model={model} />
        </Workspace.Provider>
      ) : (
        groups.map(section)
      )}
      {view !== 'board' && (view === 'list' || lane) && composer}
    </div>
  )
}
