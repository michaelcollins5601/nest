import { useEffect, useRef, type PointerEvent } from 'react'
import { useNest } from '../shared'

type Props = {
  thumbnail: boolean
  centered: boolean
  preview: (width?: number) => void
  commit: (width: number) => void
}

export default function ImageCorners({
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
    const image = frame.getBoundingClientRect()
    const available = handle.closest('.page-files')!.clientWidth
    if (!available || !image.height || !image.width) return
    const startWidth = thumbnail
      ? image.width
      : frame.closest('.file-card')!.getBoundingClientRect().width
    const { pointerId, clientX, clientY } = e
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    handle.setPointerCapture(pointerId)
    const horizontal = corner.endsWith('e') ? 1 : -1
    const vertical = corner.startsWith('s') ? 1 : -1
    let next: number | undefined

    function move(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      const dx = horizontal * (event.clientX - clientX)
      const dy = vertical * (event.clientY - clientY)
      if (next === undefined && Math.hypot(dx, dy) < 3) return
      // Blend both axes continuously. A centered image grows on both sides.
      const travel =
        Math.abs(dx) * (centered ? 0.5 : 1) +
        (Math.abs(dy) * image.height) / image.width
      const delta = travel
        ? (dx * Math.abs(dx) + dy * Math.abs(dy)) / travel
        : 0
      if (thumbnail && delta < 3) {
        next = undefined
        preview()
        return
      }
      const percent = Math.round((100 * (startWidth + delta)) / available)
      next = Math.min(100, Math.max(20, percent))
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

  return ['nw', 'ne', 'sw', 'se'].map((corner) => (
    <span
      key={corner}
      className="image-corner"
      data-corner={corner}
      aria-hidden="true"
      title={t('גרירה לשינוי גודל התמונה', 'Drag to resize image')}
      onPointerDown={(event) => start(event, corner)}
    />
  ))
}
