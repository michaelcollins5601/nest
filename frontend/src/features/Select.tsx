import { createElement, type ComponentProps } from 'react'

const customizable =
  CSS.supports('appearance', 'base-select') &&
  'HTMLSelectedContentElement' in window

// Give the closed picker its own text box. Native menus keep their usual markup.
export default function Select({
  children,
  ...props
}: ComponentProps<'select'>) {
  return (
    <select {...props}>
      {customizable && (
        <button type="button">{createElement('selectedcontent')}</button>
      )}
      {children}
    </select>
  )
}
