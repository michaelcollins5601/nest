import { useLocalOrder, useReorder } from './reorder'
import InlineNote from './InlineNote'
import { useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragMoveEvent,
} from '@dnd-kit/core'
import {
  ArrowDown,
  ArrowUp,
  Layers,
  Tag,
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  Ellipsis,
  ListTree,
  Plus,
  X,
} from 'lucide-react'
import { useNest, type Field, type Item } from '../shared'
import ItemFields from './ItemFields'
import {
  optionField,
  unset,
  type CollectionModel,
  type Group as LaneInfo,
} from './collectionModel'
import './board.css'

type Target = { lane: string; before: string | null }

// Keep the source in the flow. The pointer crosses stable card midpoints even
// when the dragged card is taller than the other cards in its destination.
function insertionBefore(lane: HTMLElement, active: string, y: number) {
  for (const card of lane.querySelectorAll<HTMLElement>('.board-card')) {
    if (card.dataset.item === active) continue
    const rect = card.getBoundingClientRect()
    if (y < rect.top + rect.height / 2) return card.dataset.item!
  }
  return null
}

const detect: CollisionDetection = (args) => {
  const hit = pointerWithin(args)[0]
  const lane = args.droppableContainers.find((c) => c.id === hit?.id)?.node
    .current
  if (!hit || !lane || !args.pointerCoordinates) return []
  const before = insertionBefore(
    lane,
    String(args.active.id),
    args.pointerCoordinates.y,
  )
  return [{ ...hit, data: { ...hit.data, before } }]
}

function destination(event: DragMoveEvent): Target | null {
  const hit = event.collisions?.[0]
  return hit ? { lane: String(hit.id), before: hit.data?.before ?? null } : null
}

export default function Board({ model }: { model: CollectionModel }) {
  const { items, write } = useNest()
  const { group: field, groupFor: laneFor, byKey, sorted } = model
  const [drag, setDrag] = useState<Item | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [moving, setMoving] = useState<Item | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 220, tolerance: 8 },
    }),
  )
  async function move(item: Item, to: Target) {
    setMoving(null)
    const from = laneFor(item)
    const dest = byKey.get(to.lane)
    if (!dest) return
    const saved = await model.move(item, dest, to.before)
    // A lane change remounts the card, so the original dialog trigger is gone.
    if (moving && saved && from.id !== to.lane)
      requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          document.getElementById('move-' + item.id)?.focus()
      })
  }

  function clear() {
    setDrag(null)
    setTarget(null)
  }
  const order = useLocalOrder(
    'nest-lanes-' + field?.id,
    model.all.map((g) => g.id),
  )
  const all = optionField(field)
    ? model.all
    : order.current.map((id) => byKey.get(id)!)
  const shown = new Set(model.groups.map((g) => g.id))
  const visible = all.filter((g) => shown.has(g.id))
  const dragLane = useReorder(
    'grid',
    visible.map((g) => g.id),
    (ids) => {
      if (!field) return
      let i = 0
      const next = all.map((g) => (shown.has(g.id) ? ids[i++] : g.id))
      if (optionField(field))
        void write('/board/order', { field_id: field.id, ids: next })
      else order.save(next)
    },
    '.board-heading',
  )
  return (
    <div className="board-view">
      <DndContext
        sensors={sensors}
        collisionDetection={detect}
        onDragStart={(e) =>
          setDrag(items.find((item) => item.id === e.active.id) ?? null)
        }
        onDragMove={(e) => setTarget(destination(e))}
        onDragCancel={clear}
        onDragEnd={(e) => {
          const to = destination(e)
          if (drag && to) move(drag, to)
          clear()
        }}
      >
        <div className="board-grid" data-grouped={!!field}>
          {visible.map((lane) => (
            <Lane
              key={lane.id}
              lane={lane}
              reorder={dragLane(lane.id, lane.label)}
              field={field}
              first={field?.kind === 'status' && lane === model.all[1]}
              onMove={setMoving}
              target={target}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {drag && (
            <div className="board-card board-ghost">
              <CardText item={drag} />
              {drag.note && <bdi className="note-line">{drag.note}</bdi>}
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {moving && (
        <MoveDialog
          item={moving}
          current={laneFor(moving)}
          lanes={all}
          sorted={sorted}
          close={() => setMoving(null)}
          move={(to) => move(moving, to)}
        />
      )}
    </div>
  )
}

function Lane({
  reorder,
  lane,
  field,
  first,
  onMove,
  target,
}: {
  reorder: HTMLAttributes<HTMLElement>
  lane: LaneInfo
  field?: Field
  first: boolean
  onMove: (item: Item) => void
  target: Target | null
}) {
  const { t, add } = useNest()
  const { setNodeRef } = useDroppable({ id: lane.id })
  const over = target?.lane === lane.id
  const Icon = !field
    ? Layers
    : lane.id === unset
      ? CircleMinus
      : field.kind !== 'status'
        ? Tag
        : lane.done
          ? CircleCheck
          : first
            ? CircleDashed
            : CircleDot
  const plus = () => add(field?.id, lane.value)
  return (
    <section
      className={'board-lane' + (over ? ' is-target' : '')}
      data-lane={lane.id}
      {...reorder}
      aria-label={lane.label}
      ref={setNodeRef}
    >
      <div className="board-heading" tabIndex={0}>
        <Icon
          size={18}
          color={
            lane.done
              ? 'var(--green)'
              : first || lane.id === unset
                ? 'var(--muted)'
                : 'var(--accent)'
          }
        />
        <bdi>{lane.label}</bdi>
        <span>{lane.cards.length}</span>
        <button
          className="icon"
          aria-label={t('הוספה אל ', 'Add to ') + lane.label}
          onClick={plus}
        >
          <Plus size={17} />
        </button>
      </div>
      <div
        className={
          'board-stack' + (over && !target.before ? ' insert-end' : '')
        }
      >
        {lane.cards.map((item) => (
          <Card
            key={item.id}
            item={item}
            onMove={() => onMove(item)}
            insert={over && target.before === item.id}
          />
        ))}
      </div>
      <button className="board-add" onClick={plus}>
        <Plus size={16} />
        {t('הוספה', 'Add')}
      </button>
    </section>
  )
}

function Card({
  item,
  onMove,
  insert,
}: {
  item: Item
  onMove: () => void
  insert: boolean
}) {
  const { open, t, busy } = useNest()
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: item.id,
    disabled: busy,
  })
  return (
    <article
      data-item={item.id}
      ref={setNodeRef}
      className={
        'board-card' +
        (isDragging ? ' is-dragging' : '') +
        (insert ? ' insert-before' : '')
      }
    >
      <div className="card-body" {...listeners}>
        <button
          type="button"
          className="board-open"
          id={'card-' + item.id}
          onClick={() => open(item.id)}
        >
          <CardText item={item} />
        </button>
        <ItemFields item={item} />
      </div>
      {item.note && <InlineNote item={item} />}
      <button
        className="icon board-move"
        id={'move-' + item.id}
        onClick={onMove}
        aria-haspopup="dialog"
        aria-label={t('העברה בלוח', 'Move in board') + ' · ' + item.name}
        title={t('העברה בלוח', 'Move in board')}
      >
        <Ellipsis size={17} />
      </button>
    </article>
  )
}

function CardText({ item }: { item: Item }) {
  const { childrenOf, t } = useNest()
  const children = childrenOf(item.id).length
  return (
    <>
      <span className="board-name">
        {item.icon && (
          <bdi className="custom-symbol" aria-hidden="true">
            {item.icon}
          </bdi>
        )}
        <bdi>{item.name}</bdi>
      </span>
      {children > 0 && (
        <span className="board-meta">
          <span>
            <ListTree size={15} />
            {children} {t('פריטים בפנים', 'child items')}
          </span>
        </span>
      )}
    </>
  )
}

function MoveDialog({
  item,
  current,
  lanes,
  sorted,
  close,
  move,
}: {
  item: Item
  current: LaneInfo
  sorted: boolean
  lanes: LaneInfo[]
  close: () => void
  move: (to: Target) => void
}) {
  const { t, menu } = useNest()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const index = current.cards.indexOf(item)
  return (
    <dialog
      className="lane-dialog"
      aria-label={t('העברה בלוח', 'Move in board')}
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="board-heading" tabIndex={0}>
          <bdi>{item.name}</bdi>
          <button
            className="icon"
            onClick={close}
            aria-label={t('סגירה', 'Close')}
          >
            <X size={16} />
          </button>
        </div>
        {lanes.length > 1 && (
          <>
            <p>{t('העברה לעמודה', 'Move to lane')}</p>
            {lanes.map((l) => (
              <button
                key={l.id}
                className="lane-choice"
                disabled={l === current}
                onClick={() => move({ lane: l.id, before: null })}
              >
                <bdi>{l.label}</bdi>
                {l === current && <Check size={15} />}
              </button>
            ))}
          </>
        )}
        <div className="board-order">
          <button
            disabled={sorted || index <= 0}
            onClick={() =>
              move({ lane: current.id, before: current.cards[index - 1].id })
            }
          >
            <ArrowUp size={15} />
            {t('למעלה', 'Up')}
          </button>
          <button
            disabled={sorted || index < 0 || index === current.cards.length - 1}
            onClick={() =>
              move({
                lane: current.id,
                before: current.cards[index + 2]?.id ?? null,
              })
            }
          >
            <ArrowDown size={15} />
            {t('למטה', 'Down')}
          </button>
        </div>
        <button
          className="lane-choice"
          onClick={() => {
            close()
            menu(item)
          }}
        >
          <Ellipsis size={16} />
          {t('פעולות נוספות', 'More actions')}
        </button>
      </div>
    </dialog>
  )
}
