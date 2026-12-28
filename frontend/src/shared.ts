export type Kind = 'text' | 'number' | 'date' | 'checkbox' | 'select' | 'status'
export type Option = {
  id: string
  label: string
  is_done: boolean
  archived: boolean
}
export type Field = {
  id: string
  owner_id: string | null
  label: string
  kind: Kind
  options: Option[]
  archived: boolean
}
export type Item = {
  note: string
  icon: string
  id: string
  name: string
  parent_id: string | null
  position: number
  trashed_at: string | null
  values: Record<string, string | number | boolean>
}
export type Snapshot = {
  can_undo: boolean
  can_redo: boolean
  revision: number
  items: Item[]
  fields: Field[]
  views: Record<string, 'list' | 'table' | 'board'>
}
import { createContext, useContext } from 'react'
export type ID = string | null
export type View = 'list' | 'board' | 'table'
export type Context = {
  state: Snapshot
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
  add: (field_id?: string, option_id?: string | null) => void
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
