import { useEffect, useRef, useState } from 'react'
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
  CalendarDays,
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  Ellipsis,
  ListTree,
  Plus,
  Settings2,
  X,
} from 'lucide-react'
import { useNest, type Field, type Item } from '../shared'
import './board.css'

type LaneInfo = { id: string; label: string; done: boolean; cards: Item[] }
type Target = { lane: string; before: string | null }
const unset = 'unassigned'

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

export default function Board() {
  const { parent, fields, t, write, editField, busy } = useNest()
  const choices = fields.filter((f) => f.kind === 'status')
  const key = 'nest.board.' + (parent ?? 'root')
  const [group, setGroup] = useState(() => localStorage.getItem(key))
  const field = choices.find((f) => f.id === group) ?? choices[0]
  const requested = useRef<string | null>(null)
  const [failed, setFailed] = useState(false)
  async function create() {
    requested.current = key
    setFailed(false)
    const result = await write('/fields', {
      owner_id: parent,
      label: t('סטטוס', 'Status'),
      kind: 'status',
      options: [
        { label: t('לביצוע', 'To do') },
        { label: t('בתהליך', 'In progress') },
        { label: t('הושלם', 'Done'), is_done: true },
      ],
    })
    if (!result) setFailed(true)
  }
  useEffect(() => {
    if (field) requested.current = null
    else if (!busy && requested.current !== key) void create()
  }, [field, key, busy])
  useEffect(() => setGroup(localStorage.getItem(key)), [key])
  if (!field)
    return failed ? (
      <button className="btn" onClick={create} disabled={busy}>
        {t('יצירת שדה סטטוס', 'Create status field')}
      </button>
    ) : (
      <p role="status">{t('מכין את הלוח…', 'Preparing board…')}</p>
    )

  return (
    <div className="board-view">
      <div className="board-controls">
        <label>
          {t('קיבוץ לפי', 'Group by')}
          {choices.length > 1 ? (
            <select
              aria-label={t('שדה סטטוס', 'Status field')}
              value={field.id}
              onChange={(e) => {
                setGroup(e.target.value)
                localStorage.setItem(key, e.target.value)
              }}
            >
              {choices.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          ) : (
            <bdi>{field.label}</bdi>
          )}
        </label>
        <button
          className="icon"
          aria-label={t('עריכת עמודות', 'Edit lanes')}
          title={t('עריכת עמודות', 'Edit lanes')}
          onClick={() => editField(field)}
        >
          <Settings2 size={16} />
        </button>
      </div>
      <BoardGrid key={field.id} field={field} />
    </div>
  )
}

function BoardGrid({ field }: { field: Field }) {
  const { items, t, write } = useNest()
  const [drag, setDrag] = useState<Item | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [moving, setMoving] = useState<Item | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 220, tolerance: 8 },
    }),
  )
  const unassigned: LaneInfo = {
    id: unset,
    label: t('ללא סטטוס', 'Unassigned'),
    done: false,
    cards: [],
  }
  const lanes: LaneInfo[] = field.options
    .filter((o) => !o.archived)
    .map((o) => ({
      id: o.id,
      label: o.label,
      done: o.is_done,
      cards: [],
    }))
  const laneById = new Map(lanes.map((l) => [l.id, l]))
  function laneFor(item: Item) {
    return laneById.get(String(item.values[field.id])) ?? unassigned
  }
  for (const item of items) laneFor(item).cards.push(item)

  function move(item: Item, to: Target) {
    setMoving(null)
    const from = laneFor(item)
    if (
      to.lane === from.id &&
      (from.cards[from.cards.indexOf(item) + 1]?.id ?? null) === to.before
    )
      return
    void write('/board/drop', {
      item_id: item.id,
      field_id: field.id,
      option_id: to.lane === unset ? null : to.lane,
      before_id: to.before,
    })
  }

  function clear() {
    setDrag(null)
    setTarget(null)
  }
  const all = [unassigned, ...lanes]
  return (
    <>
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
        <div className="board-grid">
          {all
            .filter((l) => l !== unassigned || l.cards.length || !lanes.length)
            .map((lane) => (
              <Lane
                key={lane.id}
                lane={lane}
                field={field}
                first={lane === lanes[0]}
                onMove={setMoving}
                target={target}
              />
            ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {drag && (
            <div className="board-card board-ghost">
              <CardText item={drag} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {moving && (
        <MoveDialog
          item={moving}
          current={laneFor(moving)}
          lanes={all}
          close={() => setMoving(null)}
          move={(to) => move(moving, to)}
        />
      )}
    </>
  )
}

function Lane({
  lane,
  field,
  first,
  onMove,
  target,
}: {
  lane: LaneInfo
  field: Field
  first: boolean
  onMove: (item: Item) => void
  target: Target | null
}) {
  const { t, add } = useNest()
  const { setNodeRef } = useDroppable({ id: lane.id })
  const over = target?.lane === lane.id
  const Icon =
    lane.id === unset
      ? CircleMinus
      : lane.done
        ? CircleCheck
        : first
          ? CircleDashed
          : CircleDot
  const plus = () => add(field.id, lane.id === unset ? null : lane.id)
  return (
    <section
      className={'board-lane' + (over ? ' is-target' : '')}
      data-lane={lane.id}
      aria-label={lane.label}
      ref={setNodeRef}
    >
      <div className="board-heading">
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
      <button
        type="button"
        className="board-open"
        id={'card-' + item.id}
        onClick={() => open(item.id)}
        {...listeners}
      >
        <CardText item={item} />
      </button>
      <button
        className="icon board-move"
        onClick={onMove}
        aria-label={t('העברה בלוח', 'Move in board') + ' · ' + item.name}
        title={t('העברה בלוח', 'Move in board')}
      >
        <Ellipsis size={17} />
      </button>
    </article>
  )
}

function CardText({ item }: { item: Item }) {
  const { childrenOf, fields, he, t } = useNest()
  const children = childrenOf(item.id).length
  const category = fields.find((f) => f.kind === 'select' && item.values[f.id])
  const option = category?.options.find(
    (o) => o.id === item.values[category.id] && !o.archived,
  )
  const date = fields.find((f) => f.kind === 'date' && item.values[f.id])
  const dateText =
    date &&
    new Date(item.values[date.id] + 'T12:00:00').toLocaleDateString(
      he ? 'he-IL' : 'en-US',
      { month: 'short', day: 'numeric' },
    )
  return (
    <>
      {option && (
        <span
          className="board-tag"
          data-color={category!.options.indexOf(option) % 4}
        >
          <bdi>{option.label}</bdi>
        </span>
      )}
      <bdi className="board-name">{item.name}</bdi>
      {(dateText || children > 0) && (
        <span className="board-meta">
          {dateText && (
            <span>
              <CalendarDays size={14} />
              {dateText}
            </span>
          )}
          {children > 0 && (
            <span title={t('פריטים בפנים', 'Child items')}>
              <ListTree size={15} />
              {children}
            </span>
          )}
        </span>
      )}
    </>
  )
}

function MoveDialog({
  item,
  current,
  lanes,
  close,
  move,
}: {
  item: Item
  current: LaneInfo
  lanes: LaneInfo[]
  close: () => void
  move: (to: Target) => void
}) {
  const { t, menu } = useNest()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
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
        <div className="board-heading">
          <bdi>{item.name}</bdi>
          <button
            className="icon"
            onClick={close}
            aria-label={t('סגירה', 'Close')}
          >
            <X size={16} />
          </button>
        </div>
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
        <div className="board-order">
          <button
            disabled={index <= 0}
            onClick={() =>
              move({ lane: current.id, before: current.cards[index - 1].id })
            }
          >
            <ArrowUp size={15} />
            {t('למעלה', 'Up')}
          </button>
          <button
            disabled={index < 0 || index === current.cards.length - 1}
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
