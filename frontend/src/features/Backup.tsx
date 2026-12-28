import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { useNest } from '../shared'
export default function Backup() {
  const { t, write, busy, state } = useNest()
  const picker = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{
    data: unknown
    count: number
    revision: number
  }>()
  const [invalid, setInvalid] = useState(false)
  async function load(file: File) {
    setPending(undefined)
    setInvalid(false)
    try {
      const data = JSON.parse(await file.text())
      if (
        data?.format !== 'nest' ||
        data.version !== 1 ||
        !Array.isArray(data.items)
      )
        throw Error()
      setPending({ data, count: data.items.length, revision: state.revision })
    } catch {
      setInvalid(true)
    }
  }
  return (
    <section className="backup">
      <h3>{t('נתונים וגיבויים', 'Data and backups')}</h3>
      <p>
        {t(
          'נשמרים עד שבעה גיבויים יומיים במחשב. אפשר לייצא עותק נוסף לכונן אחר.',
          'Up to seven daily copies stay on this computer. Export another copy to a different drive.',
        )}
      </p>
      <div className="flex gap-2 flex-wrap">
        <a
          className="btn inline-flex gap-2 items-center"
          href="/api/export"
          download="nest.json"
        >
          <Download size={15} />
          {t('ייצוא JSON', 'Export JSON')}
        </a>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void load(file)
            e.target.value = ''
          }}
        />
        <button className="btn" onClick={() => picker.current?.click()}>
          <Upload size={15} />
          {t('ייבוא JSON', 'Import JSON')}
        </button>
      </div>
      {invalid && (
        <p role="alert" className="danger">
          {t('קובץ גיבוי לא תקין', 'Invalid backup file')}
        </p>
      )}
      {pending && (
        <div role="alert">
          <p>
            {t(
              'הייבוא יחליף את כל המרחב וימחק את היסטוריית העריכה. עותק של המצב הקודם יישמר במחשב.',
              'Import replaces the entire workspace and clears edit history. A local safety copy will be kept.',
            )}
          </p>
          <p>
            {t('פריטים בקובץ', 'Items in file')} · {pending.count}
          </p>
          <div className="flex gap-2 flex-wrap">
            <button className="btn" onClick={() => setPending(undefined)}>
              {t('ביטול', 'Cancel')}
            </button>
            <button
              className="btn danger"
              disabled={busy || pending.revision !== state.revision}
              onClick={async () => {
                const saved = await write('/import', {
                  confirm: true,
                  data: pending.data,
                })
                if (saved) location.assign('/')
                else setPending(undefined)
              }}
            >
              {t('אישור החלפה', 'Confirm replacement')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
