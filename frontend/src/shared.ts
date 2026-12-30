export type Kind =
  | 'multi'
  | 'url'
  | 'relation'
  | 'text'
  | 'number'
  | 'date'
  | 'checkbox'
  | 'select'
  | 'status'
export type Option = {
  display_position?: number
  id: string
  label: string
  is_done: boolean
  archived: boolean
}
export type Field = {
  display_position: number | null
  id: string
  role: 'due' | 'completion' | null
  owner_id: string | null
  label: string
  kind: Kind
  options: Option[]
  archived: boolean
}
export type CellValue = string | number | boolean | string[] | null
export type Attachment = {
  id: string
  name: string
  mime: string
  size: number
  text: string
  display: 'card' | 'preview'
  align: 'start' | 'center' | 'end'
  width: number
  height: number | null
  card_width: number | null
}
export type Item = {
  attachments?: Attachment[]
  note: string
  icon: string
  id: string
  name: string
  parent_id: string | null
  position: number
  trashed_at: string | null
  progress?: { done: number; total: number }
  values: Record<string, string | number | boolean | string[]>
}
export type Snapshot = {
  can_undo: boolean
  can_redo: boolean
  revision: number
  items: Item[]
  fields: Field[]
  views: Record<string, View>
  smart_views: Smart[]
}
import { createContext, useContext } from 'react'
export type ID = string | null
export type View = 'gallery' | 'list' | 'board' | 'table'
export type Context = {
  pins: string[]
  orderPins: (ids: string[]) => void
  togglePin: (id: string) => void
  state: Snapshot
  paths: Map<string, string>
  index: Map<string, Item>
  parent: ID
  items: Item[]
  fields: Field[]
  childrenOf: (id: ID) => Item[]
  t: (he: string, en: string) => string
  he: boolean
  write: (
    path: string,
    body: unknown,
    method?: string,
  ) => Promise<Snapshot | null>
  open: (id: ID) => void
  menu: (item: Item) => void
  editField: (field?: Field) => void
  add: (field_id?: string, option_id?: CellValue) => void
  sorted?: boolean
  moveGroup?: (id: string, target: string) => void
  visibleFields?: Field[]
  busy: boolean
}
export const Workspace = createContext<Context>(null!)
export const useNest = () => useContext(Workspace)
export function shade(field: Field, option: Option) {
  if (field.kind === 'status')
    return option.is_done
      ? 'done'
      : option === field.options[0]
        ? 'todo'
        : 'active'
  return String(field.options.indexOf(option) % 4)
}

export type Preset = 'today' | 'week' | 'waiting' | 'urgent'
export type Rule = {
  scope: ID
  preset: Preset
  field_ids: string[]
  option_ids: string[]
  auto_due: boolean
  hide_done: boolean
  week_start: number
  sort: 'date' | 'name'
  group: 'parent' | 'none'
}
export type Smart = { id: string; name: string; rule: Rule }
