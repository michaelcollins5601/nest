import { useEffect, useRef, type PointerEvent } from 'react'
import { useNest } from '../shared'

export type FileSize =
  { card_width: number } | { width: number; height?: number }

type Props = {
  kind: 'image' | 'pdf' | 'card'
  thumbnail: boolean
  centered: boolean
  preview: (size?: FileSize) => void
  commit: (size: FileSize) => void
}

export default function ResizeHandles({
  kind,
  thumbnail,
  centered,
  preview,
  commit,
}: Props) {
  const { t } = useNest()
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  function start(e: PointerEvent<HTMLSpanElement>, corner: string) {
    if (!e.isPrimary || e.button !== 0 || active.current) return
    e.preventDefault()
    e.stopPropagation()
    const handle: HTMLSpanElement = e.currentTarget
    const frame = handle.parentElement!
    const bounds = frame.getBoundingClientRect()
    const available = handle.closest('.page-files')!.clientWidth
    if (!available || !bounds.height || !bounds.width) return
    const startWidth = thumbnail
      ? bounds.width
      : frame.closest('.file-card')!.getBoundingClientRect().width
    const { pointerId, clientX, clientY } = e
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    handle.setPointerCapture(pointerId)
    const horizontal = corner.endsWith('e') ? 1 : -1
    const vertical = corner.startsWith('s') ? 1 : -1
    const pdf = frame.querySelector('iframe')
    const startHeight = pdf?.getBoundingClientRect().height ?? 300
    let next: FileSize | undefined

    function move(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      const dx = horizontal * (event.clientX - clientX)
      const dy = vertical * (event.clientY - clientY)
      if (next === undefined && Math.hypot(dx, dy) < 3) return
      if (kind === 'card') {
        const limit = Math.max(190, Math.min(4096, available))
        if (Math.abs(dx) < 3 && !next) return
        next = {
          card_width: Math.round(
            Math.max(190, Math.min(limit, startWidth + dx)),
          ),
        }
        preview(next)
        return
      }
      if (kind === 'pdf') {
        const width = Math.round(
          (100 * (startWidth + dx * (centered ? 2 : 1))) / available,
        )
        next = {
          width: Math.min(100, Math.max(20, width)),
          height: Math.min(2000, Math.max(160, Math.round(startHeight + dy))),
        }
        preview(next)
        return
      }
      // Blend both axes continuously. A centered image grows on both sides.
      const travel =
        Math.abs(dx) * (centered ? 0.5 : 1) +
        (Math.abs(dy) * bounds.height) / bounds.width
      const delta = travel
        ? (dx * Math.abs(dx) + dy * Math.abs(dy)) / travel
        : 0
      if (thumbnail && delta < 3) {
        next = undefined
        preview()
        return
      }
      const percent = Math.round((100 * (startWidth + delta)) / available)
      next = { width: Math.min(100, Math.max(20, percent)) }
      preview(next)
    }

    function finish(save: boolean) {
      controller.abort()
      active.current = null
      if (handle.hasPointerCapture(pointerId))
        handle.releasePointerCapture(pointerId)
      if (save && next !== undefined) commit(next)
      else preview()
    }
    handle.addEventListener('pointermove', move, { signal })
    for (const type of [
      'pointerup',
      'lostpointercapture',
      'pointercancel',
    ] as const) {
      handle.addEventListener(
        type,
        (event: globalThis.PointerEvent) => {
          if (event.pointerId === pointerId) finish(type === 'pointerup')
        },
        { signal },
      )
    }
    window.addEventListener('blur', () => finish(false), { signal })
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        finish(false)
      },
      { signal, capture: true },
    )
  }

  const title =
    kind === 'image'
      ? t('גרירה לשינוי גודל התמונה', 'Drag to resize image')
      : kind === 'pdf'
        ? t('גרירה לשינוי גודל המסמך', 'Drag to resize PDF')
        : t('גרירה לשינוי רוחב הכרטיס', 'Drag to resize card')
  return (kind === 'card' ? ['w', 'e'] : ['nw', 'ne', 'sw', 'se']).map(
    (corner) => (
      <span
        key={corner}
        className="file-handle"
        data-corner={corner}
        aria-hidden="true"
        title={title}
        onPointerDown={(event) => start(event, corner)}
      />
    ),
  )
}
