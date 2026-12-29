import { useState } from 'react'
import { ArchiveRestore, Trash2 } from 'lucide-react'
import { useNest, type Field } from '../shared'
import './fields.css'

export default function FieldArchive({ fields }: { fields: Field[] }) {
  const { state, paths, t, write, busy } = useNest()
  const [reviewed, setReviewed] = useState<number | null>(null)
  const confirming = reviewed === state.revision

  async function empty() {
    if (busy || !confirming) return
    await write('/fields/empty-archive', { confirm: true })
    setReviewed(null)
  }

  return (
    <div className="field-archive">
      <h2 id="modal-heading">{t('ארכיון שדות', 'Field archive')}</h2>
      {!fields.length ? (
        <p role="status">{t('הארכיון ריק', 'The archive is empty')}</p>
      ) : (
        <>
          <ul>
            {fields.map(({ id, label, owner_id }) => {
              const source = owner_id
                ? paths.get(owner_id)
                : t('המרחב שלי', 'My workspace')
              return (
                <li key={id}>
                  <div>
                    <span title={label}>
                      <bdi>{label}</bdi>
                    </span>
                    <small title={source}>
                      {source ??
                        t(
                          'יש לשחזר קודם את פריט האב מסל המחזור',
                          'Restore the parent from Trash first',
                        )}
                    </small>
                  </div>
                  <button
                    className="btn"
                    disabled={busy || confirming || !source}
                    aria-label={t('שחזור ', 'Restore ') + label}
                    onClick={() =>
                      write('/fields/' + id, { archived: false }, 'PATCH')
                    }
                  >
                    <ArchiveRestore size={16} />
                    {t('שחזור', 'Restore')}
                  </button>
                </li>
              )
            })}
          </ul>
          {confirming ? (
            <>
              <p role="alert">
                {t(
                  `למחוק את כל השדות שבארכיון (${fields.length}) ואת הערכים שלהם מכל המרחב? הפריטים עצמם יישמרו.`,
                  `Delete all archived fields (${fields.length}) and their values across the workspace? Items will be kept.`,
                )}
              </p>
              <div className="field-actions">
                <button
                  className="btn"
                  disabled={busy}
                  autoFocus
                  onClick={() => setReviewed(null)}
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button className="btn danger" disabled={busy} onClick={empty}>
                  {t('אישור ריקון', 'Confirm emptying')}
                </button>
              </div>
            </>
          ) : (
            <div className="field-actions">
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => setReviewed(state.revision)}
              >
                <Trash2 size={16} />
                {t('ריקון הארכיון', 'Empty archive')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
