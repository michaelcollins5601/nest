import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react'
import { useNest, type Field } from '../shared'
import './reorder.css'

type Layout = 'vertical' | 'horizontal' | 'grid' | 'tree'
type Side = 'before' | 'after' | 'inside'
type Point = { clientX: number; clientY: number }
type GroupDrop = (id: string, group: string) => void
type Drop = (source: string, target: string, side: Side) => void

function rearrange(ids: string[], source: string, target: string, side: Side) {
  const next = ids.filter((id) => id !== source)
  next.splice(next.indexOf(target) + (side === 'after' ? 1 : 0), 0, source)
  return next
}

// Only activate after deliberate movement or a long press. Leave normal clicks,
// editing, touch scrolling and context menus to the underlying control.
function track(
  source: HTMLElement,
  label: string,
  layout: Layout,
  start: Point,
  touch: boolean,
  drop: Drop,
  moveGroup?: GroupDrop,
) {
  const controller = new AbortController()
  const { signal } = controller
  const capture = { signal, capture: true }
  const root = source.closest('dialog') ?? document.body
  const sourceSection =
    moveGroup &&
    source.matches('[data-item]') &&
    (!source.dataset.depth || source.dataset.depth === '0')
      ? source.closest('[data-collection-group]')
      : null
  const table = source.closest<HTMLElement>('.table-scroll')
  const rtl = getComputedStyle(source).direction === 'rtl'
  const group = '[data-order-group="' + source.dataset.orderGroup + '"]'
  const line = document.createElement('div')
  line.className = 'column-drop-line'
  const ghost = document.createElement('div')
  ghost.className = 'order-preview is-dragging'
  ghost.dir = 'auto'
  ghost.textContent = label
  ghost.setAttribute('aria-hidden', 'true')
  let target: HTMLElement | null = null
  let side: Side = 'before'
  let point = start
  let timer = 0,
    frame = 0
  function clearTarget() {
    if (target) delete target.dataset.dropEdge
    target = null
    line.remove()
  }
  function mark() {
    const { clientX: x, clientY: y } = point
    clearTarget()
    const hit = document.elementFromPoint(x, y)
    if (sourceSection) {
      const section = hit?.closest<HTMLElement>('[data-collection-group]')
      if (section && section !== sourceSection) {
        target = section
        section.dataset.dropEdge = 'group'
        return
      }
    }
    let cell = hit?.closest<HTMLElement>(group)
    // A column may also be dropped over its cells, below the header.
    if (
      !cell &&
      table &&
      layout === 'horizontal' &&
      hit &&
      table.contains(hit)
    ) {
      const td = hit.closest('td,th')
      const headers = table.querySelectorAll<HTMLElement>(group)
      if (td instanceof HTMLTableCellElement)
        cell = headers[Math.min(td.cellIndex, headers.length - 1)]
    }
    // Accept the whitespace between adjacent cards or tabs as a drop target.
    if (!cell && hit && hit === source.parentElement) {
      for (const sibling of hit.querySelectorAll<HTMLElement>(group)) {
        if (sibling === source) continue
        const r = sibling.getBoundingClientRect()
        if (
          x >= r.left - 10 &&
          x <= r.right + 10 &&
          y >= r.top - 10 &&
          y <= r.bottom + 10
        ) {
          cell = sibling
          break
        }
      }
    }
    if (!cell || cell.dataset.orderId === source.dataset.orderId) return
    // In grouped results, a move must stay within its source group.
    if (layout !== 'tree' && cell.parentElement !== source.parentElement) return
    const box = cell.getBoundingClientRect()
    const vertical =
      layout === 'tree' ||
      layout === 'vertical' ||
      (layout === 'grid' &&
        cell.parentElement &&
        cell.clientWidth > cell.parentElement.clientWidth * 0.8)
    // In a stacked board, headers are near the top of each tall lane.
    const heading =
      vertical && hit?.closest('.board-heading, .gallery-heading, .source')
    const offset = vertical
      ? heading
        ? 0.5
        : (y - box.top) / box.height
      : rtl
        ? (box.right - x) / box.width
        : (x - box.left) / box.width
    const forward = !!(
      source.compareDocumentPosition(cell) & Node.DOCUMENT_POSITION_FOLLOWING
    )
    const before = offset < (forward ? 0.45 : 0.55)
    const nest = layout === 'tree' && offset > 0.25 && offset < 0.75
    side = nest ? 'inside' : before ? 'before' : 'after'
    target = cell
    if (table && layout === 'horizontal') {
      const bounds = table.getBoundingClientRect()
      const edge = before !== rtl ? box.left : box.right
      line.style.left =
        Math.max(bounds.left + 1, Math.min(bounds.right - 4, edge - 1.5)) + 'px'
      line.style.top = bounds.top + 2 + 'px'
      line.style.height = bounds.height - 4 + 'px'
      root.append(line)
    } else if (nest) cell.dataset.dropEdge = 'inside'
    else if (vertical) cell.dataset.dropEdge = before ? 'top' : 'bottom'
    else cell.dataset.dropEdge = before !== rtl ? 'left' : 'right'
  }
  const area =
    table ?? source.closest<HTMLElement>('.navtree, .pinned > div, dialog')
  function scroll() {
    const { clientX: x, clientY: y } = point
    const rect = area?.getBoundingClientRect()
    const edge = (p: number, min: number, max: number) =>
      p < min + 28 ? -9 : p > max - 28 ? 9 : 0
    if (table && rect && layout === 'horizontal') {
      const dx = edge(x, rect.left, rect.right)
      if (dx) {
        const previous = table.scrollLeft
        table.scrollLeft += dx
        if (previous !== table.scrollLeft) mark()
      }
    } else {
      const dy = edge(
        y,
        Math.max(0, rect?.top ?? 0),
        Math.min(innerHeight, rect?.bottom ?? innerHeight),
      )
      if (dy) {
        const scroller =
          area && area.scrollHeight > area.clientHeight
            ? area
            : document.scrollingElement
        if (scroller) {
          const previous = scroller.scrollTop
          scroller.scrollTop += dy
          if (previous !== scroller.scrollTop) mark()
        }
      }
    }
    frame = requestAnimationFrame(scroll)
  }
  function move(p: Point) {
    point = p
    ghost.style.left =
      Math.max(
        6,
        Math.min(innerWidth - ghost.offsetWidth - 6, p.clientX + 12),
      ) + 'px'
    ghost.style.top =
      Math.max(
        6,
        Math.min(
          innerHeight - ghost.offsetHeight - 6,
          p.clientY - ghost.offsetHeight - 10,
        ),
      ) + 'px'
    mark()
  }
  function activate() {
    source.dataset.dragging = 'true'
    root.append(ghost)
    move(point)
    frame = requestAnimationFrame(scroll)
  }
  function cancel() {
    controller.abort()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    clearTarget()
    delete source.dataset.dragging
    ghost.remove()
  }
  // Mouseup can synthesize a click even after a cancelled drag.
  function suppressClick() {
    const suppress = (click: Event) => {
      click.preventDefault()
      click.stopImmediatePropagation()
    }
    document.addEventListener('click', suppress, { capture: true, once: true })
    setTimeout(() => document.removeEventListener('click', suppress, true), 0)
  }
  function finish(p: Point, e: Event) {
    if (!ghost.isConnected) return cancel()
    e.preventDefault()
    move(p)
    const destination = target?.dataset.collectionGroup
    const id = target?.dataset.orderId
    cancel()
    suppressClick()
    if (destination) moveGroup?.(source.dataset.orderId!, destination)
    else if (id) drop(source.dataset.orderId!, id, side)
  }
  const distance = (p: Point) =>
    Math.hypot(p.clientX - start.clientX, p.clientY - start.clientY)
  if (touch) {
    timer = window.setTimeout(activate, 240)
    document.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length !== 1) return cancel()
        const p = e.touches[0]
        if (!ghost.isConnected) {
          if (distance(p) > 8) cancel()
          return
        }
        e.preventDefault()
        move(p)
      },
      { ...capture, passive: false },
    )
    document.addEventListener(
      'touchend',
      (e) => finish(e.changedTouches[0], e),
      { ...capture, passive: false },
    )
    document.addEventListener('touchcancel', cancel, capture)
    document.addEventListener('touchstart', cancel, capture)
  } else {
    document.addEventListener(
      'mousemove',
      (e) => {
        if (!ghost.isConnected) {
          if (distance(e) < 5) return
          if (
            source.matches('.option-edit') &&
            Math.abs(e.clientX - start.clientX) >
              Math.abs(e.clientY - start.clientY)
          )
            return cancel()
          activate()
        }
        e.preventDefault()
        move(e)
      },
      capture,
    )
    document.addEventListener('mouseup', (e) => finish(e, e), capture)
  }
  document.addEventListener(
    'contextmenu',
    (e) => {
      if (ghost.isConnected) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    capture,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && ghost.isConnected) {
        if (!touch)
          document.addEventListener('mouseup', suppressClick, {
            capture: true,
            once: true,
          })
        e.preventDefault()
        e.stopPropagation()
        cancel()
      }
    },
    capture,
  )
  window.addEventListener('blur', cancel, { signal })
  return cancel
}

export function useReorder(
  layout: Exclude<Layout, 'tree'>,
  ids: string[],
  save: (ids: string[], moved: string) => void,
  handle?: string,
  moveGroup?: GroupDrop,
) {
  return useDrag(
    layout,
    (from, to, side) => {
      const next = rearrange(ids, from, to, side)
      if (next.some((id, i) => ids[i] !== id)) save(next, from)
    },
    handle,
    ids,
    moveGroup,
  )
}

export function useTreeDrag(drop: Drop, moveGroup?: GroupDrop) {
  return useDrag('tree', drop, undefined, undefined, moveGroup)
}

function useDrag(
  layout: Layout,
  drop: Drop,
  handle?: string,
  ids?: string[],
  moveGroup?: GroupDrop,
) {
  const group = useId()
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])
  function allowed(target: EventTarget) {
    return (
      target instanceof Element &&
      !target.closest(
        'input:not([data-order-input]),textarea,select,a,[contenteditable],.inline-note,.icon,.disclose',
      ) &&
      (!handle || !!target.closest(handle))
    )
  }
  return (id: string, label: string) => {
    if (!moveGroup && ids && ids.length < 2) return {}
    function begin(e: MouseEvent<HTMLElement> | TouchEvent<HTMLElement>) {
      const touch = 'touches' in e
      if (touch ? e.touches.length !== 1 : e.button !== 0) return
      if (!allowed(e.target)) return
      if (
        touch &&
        e.target === document.activeElement &&
        e.target instanceof HTMLInputElement
      )
        return
      stop.current?.()
      stop.current = track(
        e.currentTarget,
        label,
        layout,
        touch ? e.touches[0] : e,
        touch,
        drop,
        moveGroup,
      )
    }
    return {
      'data-order-group': layout === 'tree' ? 'tree' : group,
      'data-order-id': id,
      onMouseDown: begin,
      onTouchStart: begin,
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (!e.altKey || e.ctrlKey || e.metaKey || !ids || !allowed(e.target))
          return
        const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
        let step = 0
        if (layout !== 'vertical') {
          if (e.key === 'ArrowLeft') step = rtl ? 1 : -1
          if (e.key === 'ArrowRight') step = rtl ? -1 : 1
        }
        if (layout !== 'horizontal') {
          if (e.key === 'ArrowUp') step = -1
          if (e.key === 'ArrowDown') step = 1
        }
        if (!step) return
        e.preventDefault()
        const siblings = Array.from(
          e.currentTarget.parentElement!.children,
        ).filter(
          (el): el is HTMLElement =>
            el instanceof HTMLElement && el.dataset.orderGroup === group,
        )
        const other =
          siblings[siblings.indexOf(e.currentTarget) + step]?.dataset.orderId
        if (other) drop(id, other, step < 0 ? 'before' : 'after')
      },
    }
  }
}

export function useOrderedItems(layout: 'grid' | 'vertical', handle?: string) {
  const { items, parent, write, sorted, moveGroup } = useNest()
  return useReorder(
    layout,
    items.map((x) => x.id),
    (ids, id) => {
      if (sorted) return
      void write('/items/' + id + '/move', {
        parent_id: parent,
        before_id: ids[ids.indexOf(id) + 1] ?? null,
      })
    },
    handle,
    moveGroup,
  )
}

export function columnIds(fields: Field[]) {
  const ids = fields.map((f) => f.id)
  ids.splice(
    fields.filter((f) => (f.display_position ?? 0) < 0).length,
    0,
    'name',
  )
  return ids
}

export function useColumns(
  fields: Field[],
  layout: 'horizontal' | 'grid' | 'vertical',
  handle?: string,
  shown = fields,
) {
  const { write } = useNest()
  const ids = columnIds(fields)
  const visible =
    layout === 'horizontal'
      ? columnIds(shown)
      : ids.filter((id) => id !== 'name')
  return useReorder(
    layout,
    visible,
    (next) => {
      if (layout !== 'horizontal') next.splice(ids.indexOf('name'), 0, 'name')
      let i = 0
      const full =
        layout === 'horizontal'
          ? ids.map((id) => (visible.includes(id) ? next[i++] : id))
          : next
      void write('/fields/order', { owner_id: fields[0].owner_id, ids: full })
    },
    handle,
  )
}

export function useLocalOrder(key: string, ids: string[]) {
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(value) ? value : []
    } catch {
      return []
    }
  })
  const valid = new Set(ids)
  const current = [...new Set([...order.filter((id) => valid.has(id)), ...ids])]
  function save(next: string[]) {
    localStorage.setItem(key, JSON.stringify(next))
    setOrder(next)
  }
  return { current, save, manual: order.length > 0 }
}
