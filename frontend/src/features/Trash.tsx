import { useState } from 'react'
import { FileText, Table2 } from 'lucide-react'
import { useNest, type Field, type Item } from '../shared'

export default function Trash({
  index,
  items,
  fields,
  close,
}: {
  index: Map<string, Item>
  items: Item[]
  fields: Field[]
  close: () => void
}) {
  const { state, paths, t, write, busy, he } = useNest()
  const [reviewed, setReviewed] = useState<number | null>(null)
  const confirming = reviewed === state.revision
  const order = new Intl.Collator(he ? 'he' : 'en', { numeric: true })
  const entries = [
    ...items.map(({ id, name, parent_id }) => ({
      id,
      name,
      parent: parent_id,
      field: false,
    })),
    ...fields.map(({ id, label, owner_id }) => ({
      id,
      name: label,
      parent: owner_id,
      field: true,
    })),
  ].sort((a, b) => order.compare(a.name, b.name))

  function restoreHint(parent: string) {
    // Find the outermost hidden ancestor, which can actually be restored now.
    let ancestor = index.get(parent)
    while (ancestor?.parent_id && !paths.has(ancestor.parent_id))
      ancestor = index.get(ancestor.parent_id)
    return ancestor
      ? t(
          `יש לשחזר קודם את ״${ancestor.name}״`,
          `Restore “${ancestor.name}” first`,
        )
      : t('יש לשחזר קודם את פריט האב', 'Restore the parent first')
  }

  async function restore(id: string, field: boolean) {
    const saved = field
      ? await write('/fields/' + id, { archived: false }, 'PATCH')
      : await write('/items/' + id + '/restore', {})
    if (saved && entries.length === 1) close()
  }

  async function emptyFields() {
    if (busy || !confirming) return
    await write('/fields/empty-archive', { confirm: true })
    setReviewed(null)
  }

  return (
    <div className="trash">
      <h2 id="modal-heading">{t('סל מחזור', 'Trash')}</h2>
      {!entries.length ? (
        <p role="status">{t('סל המחזור ריק', 'Trash is empty')}</p>
      ) : (
        <ul>
          {entries.map(({ id, name, parent, field }) => {
            const kind = field ? t('שדה', 'Field') : t('פריט', 'Item')
            const Icon = field ? Table2 : FileText
            const location = parent
              ? (paths.get(parent) ?? restoreHint(parent))
              : t('המרחב שלי', 'My workspace')
            return (
              <li className="trashrow" key={(field ? 'field-' : 'item-') + id}>
                <Icon size={18} aria-hidden="true" />
                <div>
                  <span title={name}>
                    <bdi>{name}</bdi>
                  </span>
                  <small title={location}>
                    {kind} · <bdi>{location}</bdi>
                  </small>
                </div>
                <button
                  className="btn"
                  disabled={
                    busy || confirming || (!!parent && !paths.has(parent))
                  }
                  aria-label={t('שחזור ', 'Restore ') + name}
                  aria-description={kind + ' · ' + location}
                  onClick={() => restore(id, field)}
                >
                  {t('שחזור', 'Restore')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {fields.length > 0 &&
        (confirming ? (
          <>
            <p role="alert">
              {t(
                `למחוק את כל השדות שבסל (${fields.length}) ואת הערכים שלהם מכל המרחב? הפריטים עצמם יישמרו.`,
                `Delete all fields in Trash (${fields.length}) and their values across the workspace? Items will be kept.`,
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
              <button
                className="btn danger"
                disabled={busy}
                onClick={emptyFields}
              >
                {t('אישור מחיקה', 'Confirm deletion')}
              </button>
            </div>
          </>
        ) : (
          <div className="field-actions">
            <button
              className="btn danger trash-delete"
              disabled={busy}
              onClick={() => setReviewed(state.revision)}
            >
              {t('מחיקת כל השדות שבסל', 'Delete all fields in Trash')}
            </button>
          </div>
        ))}
    </div>
  )
}
