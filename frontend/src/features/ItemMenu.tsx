import { useColumns } from './reorder'
import { PinButton } from './Pins'
import Select from './Select'
import IconPicker from './IconPicker'
import { Many, RichValue } from './RichValue'
import DatePicker from './DatePicker'
import { shade } from '../shared'
import { useState } from 'react'
import {
  ArrowUp,
  ArrowDown,
  CornerDownRight,
  CornerUpLeft,
  Trash2,
} from 'lucide-react'
import { useNest, type Item, type ID, type Field } from '../shared'
import './editor.css'

type Value = string[] | string | number | boolean | null
function FieldControl({
  itemId,
  field,
  value,
  change,
}: {
  itemId: string
  field: Field
  value: Value
  change: (v: Value) => void
}) {
  const { t } = useNest()
  const props = { className: 'input', 'aria-label': field.label }
  if (field.kind === 'multi' || field.kind === 'relation')
    return (
      <Many
        field={field}
        label={field.label}
        itemId={itemId}
        value={Array.isArray(value) ? value : []}
        change={change}
      />
    )
  if (field.kind === 'date')
    return (
      <DatePicker
        label={field.label}
        value={String(value ?? '')}
        onChange={(v) => change(v || null)}
      />
    )
  if (field.kind === 'checkbox') {
    return (
      <Select
        {...props}
        value={value === null ? '' : String(value)}
        onChange={(e) =>
          change(e.target.value === '' ? null : e.target.value === 'true')
        }
      >
        <option value="">{t('ללא ערך', 'No value')}</option>
        <option value="true">{t('כן', 'Yes')}</option>
        <option value="false">{t('לא', 'No')}</option>
      </Select>
    )
  }
  if (field.kind === 'select' || field.kind === 'status') {
    return (
      <Select
        {...props}
        value={String(value ?? '')}
        onChange={(e) => change(e.target.value || null)}
      >
        <option value="">{t('ללא ערך', 'No value')}</option>
        {field.options
          .filter((o) => !o.archived || o.id === value)
          .map((o) => (
            <option
              data-shade={shade(field, o)}
              key={o.id}
              disabled={o.archived}
              value={o.id}
              dir="auto"
            >
              {o.label}
              {o.archived ? t(' (בארכיון)', ' (archived)') : ''}
            </option>
          ))}
      </Select>
    )
  }
  return (
    <input
      {...props}
      type={field.kind}
      pattern={field.kind === 'url' ? '[Hh][Tt][Tt][Pp][Ss]?://.+' : undefined}
      step={field.kind === 'number' ? 'any' : undefined}
      dir={field.kind === 'number' ? 'ltr' : 'auto'}
      placeholder=" "
      value={String(value ?? '')}
      onChange={(e) => change(e.target.value || null)}
    />
  )
}

export default function ItemMenu({
  x,
  close,
  paths,
}: {
  x: Item
  close: () => void
  paths: Map<string, string>
}) {
  const { t, state, write, childrenOf, parent, open, busy } = useNest()
  const [name, rename] = useState(x.name)
  const [icon, setIcon] = useState(x.icon)
  const [note, setNote] = useState(x.note)
  const [draft, setDraft] = useState<Record<string, Value>>({})
  const active = state.fields.filter(
    (f) => !f.archived && f.owner_id === x.parent_id,
  )
  const columnDrag = useColumns(active, 'vertical', '.edit-property > bdi')
  const values: Record<string, Value> = {}
  for (const field of active) {
    if (!(field.id in draft)) continue
    const raw = draft[field.id]
    const v = field.kind === 'number' && raw !== null ? Number(raw) : raw
    if (v !== (x.values[field.id] ?? null)) values[field.id] = v
  }
  const dirty =
    name.trim() !== x.name ||
    note !== x.note ||
    icon.trim() !== x.icon ||
    Object.keys(values).length > 0
  const [target, setTarget] = useState(x.parent_id ?? '')
  const siblings = childrenOf(x.parent_id),
    i = siblings.findIndex((y) => y.id === x.id)
  const host = state.items.find((y) => y.id === x.parent_id)
  const blocked = new Set([x.id])
  for (const id of blocked)
    for (const child of childrenOf(id)) blocked.add(child.id)
  async function act(action: string, body: unknown, method = 'POST') {
    if (await write('/items/' + x.id + action, body, method)) {
      if (action === '/trash' && parent && blocked.has(parent))
        open(x.parent_id)
      close()
    }
  }
  const move = (p: ID, before: ID = null) =>
    act('/move', { parent_id: p, before_id: before })
  const old = state.fields.filter(
    (f) =>
      (f.archived || f.owner_id !== x.parent_id) &&
      x.values[f.id] !== undefined,
  )
  return (
    <div className="item-menu">
      <h2 id="modal-heading">{t('עריכת פריט', 'Edit item')}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (busy || !name.trim()) return
          if (!dirty) {
            close()
            return
          }
          void act(
            '',
            { name: name.trim(), icon: icon.trim(), note, values },
            'PATCH',
          )
        }}
      >
        <fieldset className="edit-fields" disabled={busy}>
          <div className="edit-identity">
            <label>
              {t('שם', 'Name')}
              <input
                autoFocus
                required
                dir="auto"
                placeholder=" "
                className="input"
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <IconPicker value={icon} change={setIcon} />
          </div>
          <label>
            {t('הערות', 'Notes')}
            <textarea
              aria-label={t('הערות', 'Notes')}
              className="input"
              rows={2}
              dir="auto"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('הוספת הערה…', 'Add a note…')}
            />
          </label>
          {active.map((f) => (
            <div
              className="edit-property"
              key={f.id}
              {...columnDrag(f.id, f.label)}
            >
              <bdi>{f.label}</bdi>
              <FieldControl
                itemId={x.id}
                field={f}
                value={f.id in draft ? draft[f.id] : (x.values[f.id] ?? null)}
                change={(v) => setDraft((prev) => ({ ...prev, [f.id]: v }))}
              />
            </div>
          ))}
          <div className="edit-save">
            <PinButton id={x.id} name={x.name} />
            <button className="btn" onClick={close} type="button">
              {t('ביטול', 'Cancel')}
            </button>
            <button className="btn primary" disabled={!name.trim()}>
              {t('שמירה', 'Save')}
            </button>
          </div>
        </fieldset>
      </form>
      <fieldset className="edit-actions" disabled={busy || dirty}>
        <h3>{t('העברה אל', 'Move to')}</h3>
        <div className="destination">
          <Select
            className="input"
            aria-label={t('יעד', 'Destination')}
            title={paths.get(target) ?? t('המרחב שלי', 'My workspace')}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">{t('המרחב שלי', 'My workspace')}</option>
            {[...paths]
              .filter(([id]) => !blocked.has(id))
              .map(([id, path]) => (
                <option key={id} value={id}>
                  {path}
                </option>
              ))}
          </Select>
          <button
            className="btn"
            disabled={target === (x.parent_id ?? '')}
            onClick={() => move(target || null)}
          >
            {t('העברה', 'Move')}
          </button>
        </div>
        <div className="arrange">
          <button
            className="btn"
            disabled={i <= 0}
            onClick={() => move(x.parent_id, siblings[i - 1].id)}
          >
            <ArrowUp size={16} />
            {t('למעלה', 'Up')}
          </button>
          <button
            className="btn"
            disabled={i === siblings.length - 1}
            onClick={() => move(x.parent_id, siblings[i + 2]?.id ?? null)}
          >
            <ArrowDown size={16} />
            {t('למטה', 'Down')}
          </button>
          <button
            className="btn"
            disabled={i <= 0}
            onClick={() => move(siblings[i - 1].id)}
          >
            <CornerDownRight size={16} />
            {t('הזחה פנימה', 'Indent')}
          </button>
          <button
            className="btn"
            disabled={!host}
            onClick={() =>
              host &&
              move(
                host.parent_id,
                childrenOf(host.parent_id)[
                  childrenOf(host.parent_id).indexOf(host) + 1
                ]?.id ?? null,
              )
            }
          >
            <CornerUpLeft size={16} />
            {t('הזחה החוצה', 'Outdent')}
          </button>
        </div>
        {!!old.length && <h3>{t('שדות קודמים', 'Previous fields')}</h3>}
        {old.map((f) => (
          <div key={f.id}>
            {f.label} · <RichValue item={x} field={f} />
          </div>
        ))}
        <button className="btn danger" onClick={() => act('/trash', {})}>
          <Trash2 size={16} />
          {t('העברה לסל המחזור', 'Move to trash')}
        </button>
      </fieldset>
    </div>
  )
}
