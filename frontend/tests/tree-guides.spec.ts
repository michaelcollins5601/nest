import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function itemCreator(page: Page) {
  let { revision } = await (await page.request.get('/api/state')).json()
  return async function add(name: string, parent_id: string | null = null) {
    const id = randomUUID()
    const response = await page.request.post('/api/items', {
      headers: { 'If-Match': String(revision) },
      data: { id, name, parent_id },
    })
    expect(response.ok()).toBeTruthy()
    revision = (await response.json()).revision
    return id
  }
}

// Check the actual SVG stroke against the live controls after reflow.
async function checkBranches(tree: Locator) {
  await expect
    .poll(() =>
      tree.evaluate((el) => {
        const svg = el.querySelector('svg.tree-guides')!
        const path = svg.querySelector('path')!
        const origin = svg.getBoundingClientRect()
        const sign = document.dir === 'rtl' ? -1 : 1
        const rows = [...el.querySelectorAll<HTMLElement>('.tree-row')]
        const first = rows.findIndex((row) =>
          row.textContent?.includes('Branch course'),
        )
        const group = rows.slice(first, first + 5)
        if (first < 0 || group.length !== 5) return false
        const bounds = group.map((row) =>
          row
            .querySelector('button.disclose svg, .tree-name > :first-child')!
            .getBoundingClientRect(),
        )
        const at = (x: number, y: number) =>
          path.isPointInStroke(new DOMPoint(x - origin.left, y - origin.top))
        // In the sidebar both courses also connect to the collection.
        for (const i of [1, 2, 3, 4]) {
          const box = bounds[i]
          const edge = sign > 0 ? box.left : box.right
          const mid = box.top + box.height / 2
          const connected = Array.from({ length: 12 }, (_, d) => d + 2).some(
            (d) => at(edge - sign * d, mid),
          )
          const nested = Number(group[i].dataset.depth) > 0
          if (connected !== nested) return false
          if (at(edge, mid)) return false
        }
        const gap = (bounds[3].bottom + bounds[4].top) / 2
        for (const icon of group[0].querySelectorAll('svg')) {
          const box = icon.getBoundingClientRect()
          if (at(box.left + box.width / 2, gap)) return false
        }
        return el.scrollWidth <= el.clientWidth + 1
      }),
    )
    .toBe(true)
}

test('Branches stay connected through resizing, note edits and collapse in both directions', async ({
  page,
}) => {
  const add = await itemCreator(page)
  const root = await add('Guide examples')
  const parent = await add('Branch course', root)
  const folder = await add('Nested work', parent)
  const task = await add('Long assignment '.repeat(6).trim(), folder)
  await add('Exam', parent)
  await add('Next course', root)
  const { revision } = await (await page.request.get('/api/revision')).json()
  const edit = await page.request.patch('/api/items/' + task, {
    headers: { 'If-Match': String(revision) },
    data: { icon: '📘', note: 'Edit this note' },
  })
  expect(edit.ok()).toBeTruthy()
  await page.goto('/items/' + root)
  const list = page.locator('.nest-outline')
  const sidebar = page.locator('.navtree')
  const toggle = (tree: Locator, id: string) =>
    tree.locator('[data-item="' + id + '"] button.disclose').click()
  for (const lang of ['he', 'en']) {
    await page.evaluate((lang) => {
      localStorage.setItem('nest-lang', lang)
      localStorage.setItem('nest-density', lang === 'en' ? 'compact' : 'normal')
    }, lang)
    await page.setViewportSize({ width: 1100, height: 780 })
    await page.reload()
    await toggle(sidebar, root)
    for (const tree of [list, sidebar]) {
      await toggle(tree, parent)
      await toggle(tree, folder)
      await checkBranches(tree)
    }
    await page.setViewportSize({ width: 320, height: 690 })
    await checkBranches(list)
    await list.locator('.inline-note').click()
    await list.locator('textarea').fill('A longer note. '.repeat(25))
    await checkBranches(list)
    await list.locator('textarea').press('Escape')
    await toggle(list, parent)
    await expect(list.locator('.tree-guides')).toHaveCount(0)
    await toggle(list, parent)
    await checkBranches(list)
  }
})

test('Deep branches leave unrelated rows in place and keep room for labels', async ({
  page,
}) => {
  const add = await itemCreator(page)
  const before = await add('חישוביות ביולוגית')
  const task = await add('מטלה קרובה', before)
  const maxDepth = 32
  const chain = [await add('ארגון המחשב')]
  for (let i = 1; i <= maxDepth; i++) {
    const parent = chain[i - 1]
    chain.push(await add('שלב ' + i, parent))
    await add('הערות ' + i, parent)
  }
  const after = await add('אנליזה נומרית')
  const other = await add('תרגיל להגשה', after)
  await page.setViewportSize({ width: 1150, height: 860 })
  await page.goto('/')
  await page.locator('main [data-view=list]').click()
  const list = page.locator('.nest-outline')
  const sidebar = page.locator('.navtree')
  for (const tree of [list, sidebar]) {
    const row = (id: string) => tree.locator('[data-item="' + id + '"]')
    const toggle = (id: string) => row(id).locator('button.disclose').click()
    const position = (id: string) =>
      row(id)
        .locator('.name-copy')
        .evaluate((el) => el.getBoundingClientRect().right)
    await toggle(before)
    await toggle(after)
    const positions = () => Promise.all([position(task), position(other)])
    const original = await positions()
    for (const id of chain.slice(0, -1)) await toggle(id)
    await expect(row(chain[maxDepth])).toBeVisible()
    expect(await positions()).toEqual(original)
    const offsets = await tree.locator('.tree-row').evaluateAll((rows) => {
      const byDepth: number[] = []
      for (const row of rows) {
        const depth = Number(row.getAttribute('data-depth'))
        byDepth[depth] = parseFloat(getComputedStyle(row).marginInlineStart)
      }
      return byDepth
    })
    if (tree === list) expect(offsets.slice(0, 4)).toEqual([0, 38, 76, 96])
    for (let i = 1; i <= maxDepth; i++)
      expect(offsets[i]).toBeGreaterThan(offsets[i - 1])
    await toggle(chain[0])
    expect(await positions()).toEqual(original)
    await toggle(chain[0])
    expect(await positions()).toEqual(original)
  }
  await page.setViewportSize({ width: 320, height: 660 })
  await page.getByLabel('הצגת סרגל', { exact: true }).click()
  await expect(page.locator('aside')).toBeInViewport()
  for (const tree of [list, sidebar]) {
    const last = tree.locator('[data-item="' + chain[maxDepth] + '"]')
    await expect(last).toBeVisible()
    expect(
      await last.locator('.name-copy').evaluate((el) => el.clientWidth),
    ).toBeGreaterThan(35)
    expect(await tree.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  }
})
