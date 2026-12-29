import { Fragment, useEffect, useRef, useState } from 'react'
import { Paperclip, X, Download } from 'lucide-react'
import { useNest, type Attachment, type Item } from '../shared'
import { useReorder } from './reorder'
import InlineNote from './InlineNote'
import FileTile from './FileTile'
import './attachments.css'

export function AttachButton({ compact = false }: { compact?: boolean }) {
  const { t } = useNest()
  const label = t('צירוף קובץ', 'Attach file')
  return (
    <button
      className={compact ? 'icon attach' : 'attach'}
      aria-label={label}
      title={label}
      onClick={() => document.getElementById('attach-picker')?.click()}
    >
      <Paperclip size={17} />
      {!compact && label}
    </button>
  )
}

function encode(file: File) {
  return new Promise<{ name: string; data: string }>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject()
    reader.onload = () =>
      resolve({ name: file.name, data: String(reader.result).split(',')[1] })
    reader.readAsDataURL(file)
  })
}

function Preview({
  file,
  url,
  close,
}: {
  file: Attachment
  url: string
  close: () => void
}) {
  const { t } = useNest()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className="file-view"
      aria-label={file.name}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="file-view-head">
        <bdi>{file.name}</bdi>
        <a
          className="icon"
          href={url + '?download=true'}
          download={file.name}
          aria-label={t('הורדה', 'Download')}
        >
          <Download size={19} />
        </a>
        <button
          className="icon"
          aria-label={t('סגירה', 'Close')}
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      {file.mime === 'application/pdf' ? (
        <iframe src={url} title={file.name} />
      ) : (
        <img src={url} alt={file.name} />
      )}
    </dialog>
  )
}

export default function PageFiles({ item }: { item: Item }) {
  const { t, write } = useNest()
  const files = item.attachments ?? []
  const path = '/items/' + item.id + '/attachments'
  const [preview, setPreview] = useState<string>()
  const visible = files.find((f) => f.id === preview)
  const [writing, setWriting] = useState<string>()
  const [dropping, setDropping] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const order = useReorder(
    'grid',
    files.map((f) => f.id),
    (next, id) => {
      void write(path + '/' + id, { position: next.indexOf(id) }, 'PATCH')
    },
    '.file-open, .file-photo',
  )
  async function upload(incoming: File[]) {
    if (!incoming.length) return
    setMessage('')
    if (incoming.reduce((n, f) => n + f.size, 0) > 25 * 1024 * 1024) {
      setMessage(
        t('אפשר לצרף עד 25 מ״ב בכל פעם', 'Attach up to 25 MiB at a time'),
      )
      return
    }
    setLoading(true)
    try {
      const batch = await Promise.all(incoming.map(encode))
      await write(path, { files: batch })
    } catch {
      setMessage(t('קריאת הקובץ נכשלה', 'Could not read file'))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    function enabled() {
      return !document.querySelector('dialog[open], main[inert]')
    }
    function paste(e: ClipboardEvent) {
      if (!enabled() || !e.clipboardData?.files.length || e.defaultPrevented)
        return
      if (
        e.target instanceof Element &&
        e.target.closest(
          'input:not(#composer),textarea:not(.page-files textarea),[contenteditable]',
        )
      )
        return
      e.preventDefault()
      void upload(Array.from(e.clipboardData.files))
    }
    function drag(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      const inside =
        enabled() && e.target instanceof Element && !!e.target.closest('main')
      setDropping(inside && e.type !== 'drop')
      e.dataTransfer.dropEffect = inside ? 'copy' : 'none'
      if (inside && e.type === 'drop')
        void upload(Array.from(e.dataTransfer.files))
    }
    function leave(e: DragEvent) {
      if (!e.relatedTarget) setDropping(false)
    }
    window.addEventListener('paste', paste)
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drag)
    window.addEventListener('dragleave', leave)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drag)
      window.removeEventListener('dragleave', leave)
    }
  }, [path, t, write])
  return (
    <div className="page-files">
      <input
        id="attach-picker"
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void upload(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {dropping && (
        <div className="file-drop">
          <Paperclip size={18} />
          {t('שחרור לצירוף הקבצים', 'Drop to attach files')} ·{' '}
          <bdi>{item.name}</bdi>
        </div>
      )}
      <InlineNote
        item={item}
        className="page-note"
        placeholder={
          files.length
            ? t('כתיבה מעל הקבצים…', 'Write above files…')
            : t('התחילו לכתוב…', 'Start writing…')
        }
      />
      {files.map((file, i) => (
        <Fragment key={file.id}>
          <FileTile
            file={file}
            path={path + '/' + file.id}
            order={order}
            open={() => setPreview(file.id)}
            writeBelow={() => setWriting(file.id)}
            index={i}
            count={files.length}
            hasTextAbove={!!(i ? files[i - 1].text : item.note)}
          />
          {i === files.length - 1 && <AttachButton />}
          <InlineNote
            key={writing === file.id ? 'editing' : 'text'}
            item={item}
            after={file}
            className="page-note"
            placeholder={
              i === files.length - 1
                ? t('כתיבה מתחת לקובץ…', 'Write below file…')
                : undefined
            }
            startEditing={writing === file.id}
            onFinish={() =>
              setWriting((id) => (id === file.id ? undefined : id))
            }
          />
        </Fragment>
      ))}
      {loading && (
        <div role="status">{t('מצרף קבצים…', 'Attaching files…')}</div>
      )}
      {message && (
        <div className="danger" role="alert">
          {message}
        </div>
      )}
      {visible && (
        <Preview
          file={visible}
          url={'/api' + path + '/' + visible.id}
          close={() => setPreview(undefined)}
        />
      )}
    </div>
  )
}
