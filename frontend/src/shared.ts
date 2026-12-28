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
  id: string
  name: string
  parent_id: string | null
  position: number
  trashed_at: string | null
  values: Record<string, string | number | boolean>
}
export type Snapshot = {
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
