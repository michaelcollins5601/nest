import { useId, useLayoutEffect, useRef, useState } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Download,
  Ellipsis,
  File,
  FileText,
  Trash2,
  Type,
} from 'lucide-react'
import { useNest, type Attachment } from '../shared'
import type { useReorder } from './reorder'
import ResizeHandles, { type FileSize } from './ResizeHandles'

function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

type Props = {
  file: Attachment
  path: string
  index: number
  count: number
  hasTextAbove: boolean
  order: ReturnType<typeof useReorder>
  open: () => void
  writeBelow: () => void
}

export default function FileTile({
  file,
  path,
  index,
  count,
  hasTextAbove,
  order,
  open,
  writeBelow,
}: Props) {
  const { t, he, write } = useNest()
  const trigger = useRef<HTMLButtonElement>(null)
  const downloadLink = useRef<HTMLAnchorElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const [width, setWidth] = useState<number>()
  const [drag, setDrag] = useState<FileSize>()
  const dragWidth = drag && 'width' in drag ? drag.width : undefined
  const cardWidth =
    drag && 'card_width' in drag ? drag.card_width : file.card_width
  const height = drag && 'height' in drag ? drag.height : file.height
  const pendingResize = useRef(0)
  const id = useId()
  const url = '/api' + path
  const pdf = file.mime === 'application/pdf'
  const image = file.mime.startsWith('image/')
  const kind = pdf
    ? 'PDF'
    : image
      ? file.mime.slice(6).toUpperCase()
      : t('קובץ', 'File')
  const expanded = file.display === 'preview' || dragWidth !== undefined
  const options = t('אפשרויות קובץ', 'File options') + ' · ' + file.name
  const download = url + '?download=true'
  const update = (
    changes: Partial<Attachment> & {
      position?: number
      shift?: 'above' | 'below'
    },
  ) => write(path, changes, 'PATCH')
  const close = () => menu.current?.hidePopover()
  useLayoutEffect(() => {
    if (!editing) return
    function position() {
      const pop = menu.current!,
        r = trigger.current!.getBoundingClientRect()
      const card = trigger
        .current!.closest('.file-card')!
        .getBoundingClientRect()
      const left = card.left - pop.offsetWidth - 10
      const right = card.right + 10
      const side =
        expanded && left >= 8
          ? left
          : expanded && right + pop.offsetWidth + 8 <= innerWidth
            ? right
            : null
      const x = side ?? (he ? r.left : r.right - pop.offsetWidth)
      const y =
        side !== null
          ? card.top
          : r.bottom + pop.offsetHeight + 10 < innerHeight
            ? r.bottom + 5
            : r.top - pop.offsetHeight - 5
      pop.style.top =
        Math.max(8, Math.min(y, innerHeight - pop.offsetHeight - 8)) + 'px'
      pop.style.left =
        Math.max(8, Math.min(x, innerWidth - pop.offsetWidth - 8)) + 'px'
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [
    editing,
    he,
    expanded,
    index,
    file.align,
    file.width,
    hasTextAbove,
    file.text,
  ])
  function resize() {
    if (width !== undefined && width !== file.width)
      void update({ width }).then(() => setWidth(undefined))
    else setWidth(undefined)
  }
  function commitResize(next: FileSize) {
    const request = ++pendingResize.current
    const changes =
      'card_width' in next ? next : { ...next, display: 'preview' as const }
    if (
      Object.entries(changes).every(
        ([key, value]) => file[key as keyof Attachment] === value,
      )
    ) {
      setDrag(undefined)
      return
    }
    void update(changes).then(() => {
      if (request === pendingResize.current) setDrag(undefined)
    })
  }
  function handles(kind: 'card' | 'pdf' | 'image') {
    return (
      <ResizeHandles
        kind={kind}
        thumbnail={kind === 'image' && file.display === 'card'}
        centered={file.align === 'center'}
        preview={setDrag}
        commit={commitResize}
      />
    )
  }
  const details = (
    <>
      {!image && (
        <span className={pdf ? 'file-type pdf' : 'file-type'}>
          {pdf ? <FileText size={23} /> : <File size={21} />}
        </span>
      )}
      <span className="file-name">
        <bdi>{file.name}</bdi>
        <small>
          {kind} · <bdi dir="ltr">{size(file.size)}</bdi>
        </small>
      </span>
    </>
  )
  return (
    <article
      className={'file-slot' + (expanded ? ' expanded' : '')}
      data-align={file.align}
      style={
        !expanded && cardWidth ? { flex: '0 1 ' + cardWidth + 'px' } : undefined
      }
      {...order(file.id, file.name)}
    >
      <div
        className={
          'file-card' +
          (image ? ' image-card' : '') +
          (drag ? ' is-dragging' : '')
        }
        style={
          expanded
            ? { width: (dragWidth ?? width ?? file.width) + '%' }
            : undefined
        }
      >
        {image && (
          <div
            className={
              'image-frame' + (dragWidth !== undefined ? ' is-dragging' : '')
            }
          >
            <button className="file-photo" onClick={open}>
              <img
                className={expanded ? undefined : 'file-thumb'}
                src={url}
                draggable={false}
                alt={file.name}
              />
            </button>
            {handles('image')}
            {dragWidth !== undefined && (
              <span className="image-size" dir="ltr">
                {dragWidth}%
              </span>
            )}
          </div>
        )}
        {pdf && (
          <div className={expanded ? 'pdf-frame' : 'pdf-card-handles'}>
            {expanded && (
              <iframe
                className="file-pdf"
                src={url}
                title={file.name}
                loading="lazy"
                style={{ height: height ?? undefined }}
              />
            )}
            {handles('pdf')}
            {dragWidth !== undefined && (
              <span className="image-size" dir="ltr">
                {dragWidth}% × {height}px
              </span>
            )}
          </div>
        )}
        {!expanded && handles('card')}
        <div className="file-info">
          <button
            className="file-open"
            title={file.name}
            onClick={image || pdf ? open : () => downloadLink.current?.click()}
          >
            {details}
          </button>
          <button
            className="icon"
            ref={trigger}
            popoverTarget={id}
            title={options}
            aria-label={options}
          >
            <Ellipsis size={19} />
          </button>
        </div>
      </div>
      <div
        ref={menu}
        id={id}
        className="file-options"
        popover="auto"
        onToggle={(e) => setEditing(e.currentTarget.matches(':popover-open'))}
      >
        <bdi>{file.name}</bdi>
        {(image || pdf) && (
          <>
            <div className="file-switch">
              <button
                aria-pressed={!expanded}
                onClick={() => void update({ display: 'card' })}
              >
                {t('כרטיס', 'Card')}
              </button>
              <button
                aria-pressed={expanded}
                onClick={() => void update({ display: 'preview' })}
              >
                {t('תצוגה מלאה', 'Inline preview')}
              </button>
            </div>
            {expanded && (
              <>
                <label className="file-width">
                  {t('רוחב', 'Width')}
                  <input
                    type="range"
                    min="20"
                    max="100"
                    step="5"
                    value={width ?? file.width}
                    onChange={(e) => setWidth(e.currentTarget.valueAsNumber)}
                    onPointerUp={resize}
                    onKeyUp={resize}
                    onPointerCancel={() => setWidth(undefined)}
                  />
                  <bdi>{width ?? file.width}%</bdi>
                </label>
                <div className="file-switch">
                  {(['start', 'center', 'end'] as const).map((align) => {
                    const left = he ? align === 'end' : align === 'start'
                    const Icon =
                      align === 'center'
                        ? AlignCenter
                        : left
                          ? AlignLeft
                          : AlignRight
                    const label =
                      align === 'center'
                        ? t('מרכז', 'Center')
                        : left
                          ? t('שמאל', 'Left')
                          : t('ימין', 'Right')
                    return (
                      <button
                        key={align}
                        aria-label={label}
                        title={label}
                        aria-pressed={file.align === align}
                        onClick={() => void update({ align })}
                      >
                        <Icon size={17} />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </>
        )}
        {count > 1 && (
          <div className="file-step">
            <button
              disabled={!index}
              onClick={() => void update({ position: index - 1 })}
            >
              <ArrowUp size={16} />
              {t('מוקדם יותר', 'Earlier')}
            </button>
            <button
              disabled={index === count - 1}
              onClick={() => void update({ position: index + 1 })}
            >
              <ArrowDown size={16} />
              {t('מאוחר יותר', 'Later')}
            </button>
          </div>
        )}
        {hasTextAbove && (
          <button
            onClick={() => {
              close()
              void update({ shift: 'above' })
            }}
          >
            <ArrowUp size={16} />
            {t('העברה מעל הטקסט', 'Move above text')}
          </button>
        )}
        {file.text && (
          <button
            onClick={() => {
              close()
              void update({ shift: 'below' })
            }}
          >
            <ArrowDown size={16} />
            {t('העברה מתחת לטקסט', 'Move below text')}
          </button>
        )}
        <button
          onClick={() => {
            close()
            writeBelow()
          }}
        >
          <Type size={16} />
          {t('כתיבה מתחת לקובץ', 'Write below file')}
        </button>
        <a
          ref={downloadLink}
          href={download}
          download={file.name}
          onClick={close}
        >
          <Download size={16} />
          {t('הורדה', 'Download')}
        </a>
        <button
          className="danger"
          onClick={() => {
            close()
            void write(path, {}, 'DELETE')
          }}
        >
          <Trash2 size={16} />
          {t('הסרת קובץ', 'Remove file')}
        </button>
      </div>
    </article>
  )
}
