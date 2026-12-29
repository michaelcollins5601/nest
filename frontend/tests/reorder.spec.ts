import { groupBy } from './collection-tools'
import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Snapshot } from '../src/shared'

async function workspace(page: Page, lang = 'he') {
  let state: Snapshot = await (await page.request.get('/api/state')).json()
  async function change(path: string, data: object, method = 'POST') {
    const res = await page.request.fetch('/api' + path, {
      method,
      data,
      headers: { 'If-Match': String(state.revision) },
    })
    expect(res.ok()).toBeTruthy()
    state = await res.json()
  }
  const owner = randomUUID()
  await change('/items', { id: owner, name: 'Courses' })
  for (const name of ['First', 'Second', 'Third'])
    await change('/items', { name, parent_id: owner })
  await change('/fields', { owner_id: owner, kind: 'number', label: 'Credits' })
  await change('/fields', { owner_id: owner, kind: 'text', label: 'Term' })
  await change('/fields', {
    owner_id: owner,
    kind: 'status',
    label: 'Status',
    options: [
      { label: 'To do' },
      { label: 'In progress' },
      { label: 'Done', is_done: true },
    ],
  })
  const [credits, term, status] = state.fields.filter(
    (f) => f.owner_id === owner,
  )
  const children = state.items.filter((x) => x.parent_id === owner)
  const item = '/items/' + children[0].id + '/values/'
  await change(item + credits.id, { value: 6 }, 'PUT')
  await change(item + term.id, { value: 'Spring' }, 'PUT')
  await change(item + status.id, { value: status.options[0].id }, 'PUT')
  await change('/views/' + owner, { kind: 'table' }, 'PUT')
  await page.addInitScript(
    ({ lang, pins }) => {
      localStorage.setItem('nest-lang', lang)
      if (!localStorage.getItem('nest-pins'))
        localStorage.setItem('nest-pins', JSON.stringify(pins))
    },
    { lang, pins: children.map((x) => x.id) },
  )
  await page.goto('/items/' + owner)
  await expect(page.locator('table')).toBeVisible()
}
for (const lang of ['he', 'en'])
  test(
    'Column drag moves values with headers and survives reload in ' + lang,
    async ({ page }) => {
      await workspace(page, lang)
      const heads = page.locator('th:not(:last-child)')
      const name = lang === 'he' ? 'שם' : 'Name'
      await heads.nth(3).dragTo(heads.nth(1))
      await expect(heads).toHaveText([name, 'Status', /Credits/, 'Term'])
      await expect(
        page.locator('tbody tr').first().locator('td input'),
      ).toHaveCount(2)
      await expect(
        page.locator('tbody tr').first().locator('td').nth(2).locator('input'),
      ).toHaveValue('6')
      await heads.first().dragTo(heads.nth(2))
      await expect(heads).toHaveText(['Status', /Credits/, name, 'Term'])
      await page.reload()
      await expect(heads).toHaveText(['Status', /Credits/, name, 'Term'])
      await heads
        .first()
        .locator('button')
        .press(lang === 'he' ? 'Alt+ArrowLeft' : 'Alt+ArrowRight')
      await expect(heads).toHaveText([/Credits/, 'Status', name, 'Term'])
      await heads.last().click()
      await expect(page.locator('dialog .field-form')).toBeVisible()
      await page.keyboard.press('Escape')
      await page.locator('[data-view="gallery"]').click()
      await expect(
        page.locator('.gallery-card').first().locator('dt'),
      ).toHaveText(['Credits', 'Status', 'Term'])
    },
  )
test('Rows, gallery cards, pins, tree and tabs drag directly without grips', async ({
  page,
}) => {
  await workspace(page, 'en')
  const names = page.locator('table .item-link')
  await names.first().dragTo(names.last())
  await expect(names).toHaveText(['Second', 'Third', 'First'])
  const pins = page.locator('.pin-open')
  await pins.last().dragTo(pins.first())
  await expect(pins).toHaveText(['Third', 'First', 'Second'])
  const tabs = page.locator('main [data-view]')
  await tabs.last().dragTo(tabs.first())
  await expect(tabs.first()).toHaveAttribute('data-view', 'gallery')
  await expect(names).toHaveCount(3)
  await tabs.first().click()
  const cards = page.locator('.gallery-card')
  await cards.last().dragTo(cards.first())
  await expect(page.locator('.gallery-heading button')).toHaveText([
    'First',
    'Second',
    'Third',
  ])
  await page.reload()
  await expect(pins).toHaveText(['Third', 'First', 'Second'])
  await expect(tabs.first()).toHaveAttribute('data-view', 'gallery')
  await page.locator('main [data-view=list]').click()
  await expect(page.locator('.handle,.lucide-grip-vertical')).toHaveCount(0)
  const rows = page.locator('main .tree-row')
  await rows.last().dragTo(rows.first(), { targetPosition: { x: 20, y: 3 } })
  await expect(page.locator('main .tree-name')).toHaveText([
    'Third',
    'First',
    'Second',
  ])
})
test('Move board lanes including Unassigned without changing card status', async ({
  page,
}) => {
  await workspace(page, 'en')
  await page.locator('main [data-view=board]').click()
  await groupBy(page, 'Status')
  const heads = page.locator('.board-heading')
  const labels = heads.locator('bdi')
  await heads.last().dragTo(heads.first())
  await expect(labels).toHaveText([
    'Done',
    'Unassigned',
    'To do',
    'In progress',
  ])
  await page.reload()
  await expect(labels).toHaveText([
    'Done',
    'Unassigned',
    'To do',
    'In progress',
  ])
  await expect(page.getByRole('region', { name: 'To do' })).toContainText(
    'First',
  )
  await expect(page.getByRole('region', { name: 'Unassigned' })).toContainText(
    'Second',
  )
})
test('Editing still works after reordering fields from the gallery and item editor', async ({
  page,
}) => {
  await workspace(page, 'en')
  await page.locator('main [data-view=gallery]').click()
  await page.getByRole('button', { name: 'Show toolbar' }).click()
  await page.getByRole('button', { name: 'Visible fields' }).click()
  const labels = page.locator('#gallery-fields label')
  await labels.last().dragTo(labels.first())
  await expect(labels).toHaveText(['Status', 'Credits', 'Term'])
  await expect(page.locator('#gallery-fields input:checked')).toHaveCount(3)
  await page.locator('.gallery-card').first().click({ button: 'right' })
  const properties = page.locator('.edit-property > bdi')
  await page
    .locator('dialog')
    .getByLabel('Term', { exact: true })
    .fill('Autumn')
  await properties.last().dragTo(properties.first())
  await expect(properties).toHaveText(['Term', 'Status', 'Credits'])
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.gallery-card').first()).toContainText('Autumn')
  await page.locator('main [data-view=table]').click()
  await expect(page.locator('th[data-kind]')).toHaveText([
    'Term',
    'Status',
    /Credits/,
  ])
})
test('Escape and dropping on the source never edit or move a column', async ({
  page,
}) => {
  await workspace(page)
  const heads = page.locator('th[data-kind]')
  const box = (await heads.first().boundingBox())!
  const target = (await heads.last().boundingBox())!
  await page.mouse.move(box.x + 35, box.y + 15)
  await page.mouse.down()
  await page.mouse.move(target.x + 30, target.y + 15)
  await expect(page.locator('.order-preview')).toBeVisible()
  await expect(page.locator('.column-drop-line')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.move(box.x + 35, box.y + 15)
  await page.mouse.up()
  await expect(page.locator('.order-preview')).toHaveCount(0)
  await page.mouse.move(box.x + 35, box.y + 15)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y + 15)
  await page.mouse.up()
  await expect(heads).toHaveText([/Credits/, 'Term', 'Status'])
  await expect(page.locator('dialog')).toHaveCount(0)
})
test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 740 } })
  test('A long press moves a column while a tap edits it', async ({ page }) => {
    await workspace(page)
    const heads = page.locator('th:not(:last-child)')
    const rect = (await heads.nth(1).boundingBox())!
    const name = (await heads.first().boundingBox())!
    const session = await page.context().newCDPSession(page)
    const x = Math.floor(rect.x + rect.width / 2),
      y = Math.floor(rect.y + rect.height / 2)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
    })
    await expect(page.locator('.order-preview')).toBeVisible()
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.floor(name.x + name.width / 2), y }],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await expect(heads).toHaveText([/Credits/, 'שם', 'Term', 'Status'])
    await expect(page.locator('dialog')).toHaveCount(0)
    await heads.first().tap()
    await expect(page.locator('dialog .field-form')).toBeVisible()
  })
})
test('Manual smart view order survives reload without changing the source', async ({
  page,
}) => {
  await workspace(page, 'en')
  const owner = page.url().split('/').at(-1)
  const state: Snapshot = await (await page.request.get('/api/state')).json()
  const status = state.fields.find(
    (f) => f.owner_id === owner && f.kind === 'status',
  )!
  const label = 'Waiting'
  let result = await page.request.patch('/api/fields/' + status.id, {
    headers: { 'If-Match': String(state.revision) },
    data: {
      options: status.options.map((o, i) => (i === 0 ? { ...o, label } : o)),
    },
  })
  expect(result.ok()).toBeTruthy()
  const second = state.items.find(
    (i) => i.parent_id === owner && i.name === 'Second',
  )!
  result = await page.request.put(
    '/api/items/' + second.id + '/values/' + status.id,
    {
      headers: { 'If-Match': String((await result.json()).revision) },
      data: { value: status.options[0].id },
    },
  )
  expect(result.ok()).toBeTruthy()
  await page.goto('/smart/waiting')
  const views = page.locator('.smart-bar').first().locator('button')
  await views.nth(2).dragTo(views.first())
  await expect(views.first()).toHaveText('Waiting')
  const rows = page
    .locator('section')
    .filter({ has: page.locator('.source', { hasText: 'Courses' }) })
    .last()
    .locator('.smart-open')
  await expect(rows).toHaveText(['First', 'Second'])
  await rows.last().dragTo(rows.first())
  await expect(rows).toHaveText(['Second', 'First'])
  await page.reload()
  await expect(rows).toHaveText(['Second', 'First'])
  await page.locator('.rules summary').click()
  await page
    .getByRole('combobox', { name: 'Sort', exact: true })
    .selectOption('name')
  await expect(rows).toHaveText(['First', 'Second'])
  await page.goto('/items/' + owner)
  await expect(page.locator('table .item-link')).toHaveText([
    'First',
    'Second',
    'Third',
  ])
})
test('Narrow board headers can move down as well as up', async ({ page }) => {
  await workspace(page)
  await page.setViewportSize({ width: 390, height: 980 })
  await page.locator('main [data-view=board]').click()
  await groupBy(page, 'Status', true)
  const lanes = page.locator('.board-heading')
  await lanes.first().dragTo(lanes.nth(1))
  await expect(lanes.locator('bdi')).toHaveText([
    'To do',
    'ללא ערך',
    'In progress',
    'Done',
  ])
  await lanes.nth(1).dragTo(lanes.first())
  await expect(lanes.locator('bdi')).toHaveText([
    'ללא ערך',
    'To do',
    'In progress',
    'Done',
  ])
})
test('Choice order can be changed without editing the assigned value', async ({
  page,
}) => {
  await workspace(page, 'en')
  await page.locator('th[data-kind=status] button').click()
  const options = page.locator('.option-edit input.input')
  await options.last().dragTo(options.first())
  await expect(options.first()).toHaveValue('Done')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.locator('.choice select').first().locator('option'),
  ).toHaveText(['Clear selection', 'Done', 'To do', 'In progress'])
  await expect(
    page.locator('.choice select').first().locator('option:checked'),
  ).toHaveText('To do')
})
