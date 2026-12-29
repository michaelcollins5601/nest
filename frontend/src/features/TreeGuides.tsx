import { useLayoutEffect, useRef } from 'react'

type Branch = {
  folder: DOMRect
  arrow: DOMRect
  children: { x: number; y: number; expanded: boolean; indent: number }[]
}

// Measure the rendered icons. Notes and wrapped names can move an icon
// away from the row's midpoint. All coordinates scroll with the tree.
function draw(svg: SVGSVGElement, rows: HTMLElement[], rtl: boolean) {
  const origin = svg.getBoundingClientRect()
  const dir = rtl ? -1 : 1
  const branches: Branch[] = []
  const ancestors: Branch[] = []
  for (const row of rows) {
    const depth = Number(row.dataset.depth)
    const arrow = row.querySelector('button.disclose svg')
    if (!depth && !arrow) continue
    const expanded =
      arrow?.parentElement?.getAttribute('aria-expanded') === 'true'
    const icon = row.querySelector('.tree-name > :first-child, .rename')!
    const target = (arrow ?? icon).getBoundingClientRect()
    if (depth) {
      const edge = rtl ? target.right : target.left
      ancestors[depth - 1].children.push({
        x: edge - origin.left - dir * (arrow ? 3 : 7),
        y: target.top - origin.top + target.height / 2,
        expanded,
        indent: Math.abs(target.left - ancestors[depth - 1].arrow.left),
      })
    }
    if (expanded) {
      const folder =
        icon.matches('.rename') || row.querySelector('.note-editor')
          ? target
          : icon.getBoundingClientRect()
      const branch: Branch = { folder, arrow: target, children: [] }
      ancestors[depth] = branch
      branches.push(branch)
    }
  }

  const segments: string[] = []
  const continuations: string[] = []
  const center = (rect: DOMRect) => rect.left - origin.left + rect.width / 2
  for (const { folder, arrow, children } of branches) {
    if (!children.length) continue
    // Narrow sidebars and larger touch controls can put a child's arrow
    // directly below the folder. Route the entire branch clear of it.
    const limit = children.reduce(
      (nearest, child) => Math.min(nearest, dir * child.x - 4),
      Infinity,
    )
    const anchor = dir * center(folder) <= limit ? folder : arrow
    const x = dir * Math.min(dir * center(anchor), limit)
    let start = anchor.bottom - origin.top + 4
    const last = children.pop()!
    // Only the direct connections should stand out when many ancestor
    // lines pass through the same expanded subtree.
    for (const [i, child] of children.entries()) {
      segments.push(`M${x} ${child.y}H${child.x}`)
      const next = children[i + 1] ?? last
      if (child.expanded) {
        const reach = Math.min(18, Math.max(8, child.indent * 2))
        const stop = child.y + reach
        segments.push(`M${x} ${start}V${stop}`)
        start = next.y - reach
        continuations.push(`M${x} ${stop}V${start}`)
      }
    }
    const r = Math.min(7, Math.abs(last.x - x), Math.max(0, last.y - start))
    segments.push(
      `M${x} ${start}V${last.y - r}Q${x} ${last.y} ${x + dir * r} ${last.y}H${last.x}`,
    )
  }
  svg.children[0].setAttribute('d', segments.join(''))
  svg.children[1].setAttribute('d', continuations.join(''))
}

export default function TreeGuides({ rtl }: { rtl: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    const svg = ref.current!
    const tree = svg.parentElement!
    const rows = Array.from(tree.querySelectorAll<HTMLElement>('.tree-row'))
    const observer = new ResizeObserver(() => draw(svg, rows, rtl))
    for (const row of rows) {
      observer.observe(row)
      observer.observe(row.querySelector('.disclose')!)
    }
    return () => observer.disconnect()
  })
  return (
    <svg ref={ref} className="tree-guides" aria-hidden="true">
      <path />
      <path opacity="0.25" strokeWidth="1" />
    </svg>
  )
}
