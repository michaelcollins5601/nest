import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Snapshot } from '../src/shared'
import { groupBy, openTools } from './collection-tools'

async function setup(page: Page, lang = 'en') {
  await page.addInitScript((l) => localStorage.setItem('nest-lang', l), lang)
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
  await change('/items', { id: owner, name: 'Review' })
  await change('/fields', {
    owner_id: owner,
    label: 'Priority',
    kind: 'select',
    options: [{ label: 'High' }, { label: 'Low' }, { label: 'Later' }],
  })
  await change('/fields', { owner_id: owner, label: 'Score', kind: 'number' })
  await change('/fields', { owner_id: owner, label: 'Flag', kind: 'checkbox' })
  const [priority, score, flag] = state.fields.filter(
    (f) => f.owner_id === owner,
  )
  for (const [i, name] of ['Alpha', 'Beta', 'Gamma', 'Delta'].entries()) {
    const id = randomUUID()
    await change('/items', { parent_id: owner, name, id })
    await change(
      '/items/' + id,
      {
        values: {
          [priority.id]: priority.options[i === 3 ? 1 : 0].id,
          [score.id]: [10, 0, 2, null][i],
          [flag.id]: [false, false, false, true][i],
        },
      },
      'PATCH',
    )
  }
  await page.goto('/items/' + owner)
  await expect(page.locator('h1')).toHaveText('Review')
  return { owner, priority }
}
const view = (page: Page, id: string) =>
  page.locator('[data-view=' + id + ']').click()
const tools = (page: Page) => page.locator('.collection-tools')
const panel = (page: Page) => page.locator('.collection-panel')
const actions = async (page: Page, name: RegExp) => {
  await openTools(page)
  await tools(page).getByRole('button', { name }).click()
}
test('Shared numeric sort and false filter persist across layouts and stay in the collection', async ({
  page,
}) => {
  const { owner } = await setup(page)
  await view(page, 'board')
  await expect(page.locator('.board-heading')).toContainText('All items')
  expect(
    (
      (await (await page.request.get('/api/state')).json()) as Snapshot
    ).fields.filter((f) => f.owner_id === owner),
  ).toHaveLength(3)
  await actions(page, /^Sort/)
  await panel(page).getByRole('button', { name: 'Score' }).click()
  await actions(page, /^Filter/)
  await panel(page).getByLabel('Filter field').selectOption({ label: 'Flag' })
  await panel(page).getByLabel('Filter value').selectOption({ label: 'No' })
  await groupBy(page, 'Priority')
  for (const [id, sel] of [
    ['board', '.board-name'],
    ['gallery', '.gallery-heading button'],
    ['table', '.item-link'],
    ['list', '.tree-name'],
  ]) {
    await view(page, id)
    await expect(page.locator('main ' + sel)).toHaveText([
      'Beta',
      'Gamma',
      'Alpha',
    ])
    await expect(tools(page)).toContainText('Priority')
  }
  await page.reload()
  await expect(page.locator('main .tree-name')).toHaveText([
    'Beta',
    'Gamma',
    'Alpha',
  ])
  await page.locator('main .tree-name').first().click()
  await expect(tools(page)).toBeHidden()
  await openTools(page)
  await expect(tools(page)).not.toContainText('Priority')
  await page.goBack()
  await expect(page.locator('main .tree-name')).toHaveText([
    'Beta',
    'Gamma',
    'Alpha',
  ])
})
test('Adding fields and independent visibility, density and empty groups survive reload', async ({
  page,
}) => {
  await setup(page)
  await actions(page, /^Add field/)
  const dialog = page.locator('dialog.modal')
  await dialog.getByLabel('Field name').fill('Owner')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await actions(page, /^Visible fields/)
  await panel(page).getByLabel('Score', { exact: true }).uncheck()
  await expect(page.locator('main .tree-row').first()).not.toContainText(
    'Score',
  )
  await view(page, 'table')
  await expect(page.locator('th')).toContainText([
    'Name',
    'Priority',
    /Score/,
    'Flag',
    'Owner',
  ])
  await view(page, 'board')
  await groupBy(page, 'Priority')
  const later = page.getByRole('region', { name: 'Later' })
  await expect(later).toBeVisible()
  await actions(page, /^Layout/)
  await panel(page).getByLabel('Show empty groups').uncheck()
  await panel(page).getByLabel('Density').selectOption('compact')
  await expect(later).toHaveCount(0)
  await page.reload()
  await expect(later).toHaveCount(0)
  await view(page, 'gallery')
  await actions(page, /^Layout/)
  await expect(panel(page).getByLabel('Density')).not.toHaveValue('compact')
  await panel(page).getByLabel('Show empty groups').check()
  await expect(later).toBeVisible()
  await view(page, 'board')
  await expect(later).toHaveCount(0)
  await view(page, 'list')
  await actions(page, /^Visible fields/)
  await expect(
    panel(page).getByLabel('Score', { exact: true }),
  ).not.toBeChecked()
})
test('Group drops change values across all layouts, even for an empty group, without nesting', async ({
  page,
}) => {
  const { owner, priority } = await setup(page)
  await groupBy(page, 'Priority')
  for (const [viewId, source, label] of [
    ['list', '.tree-name', 'Low'],
    ['table', '.item-link', 'High'],
    ['gallery', '.gallery-heading button', 'Low'],
    ['board', '.board-open', 'Later'],
  ]) {
    await view(page, viewId)
    const target = page.getByRole('region', { name: label, exact: true })
    const handle = target.locator(
      viewId === 'board' ? '.board-heading' : '.collection-heading',
    )
    const start = page.locator('main ' + source).filter({ hasText: 'Alpha' })
    if (viewId === 'board') {
      const a = await start.boundingBox(),
        b = await handle.boundingBox()
      if (!a || !b) throw new Error('missing board drag target')
      await page.mouse.move(a.x + 15, a.y + 15)
      await page.mouse.down()
      await page.mouse.move(b.x + 30, b.y + 10, { steps: 18 })
      await page.mouse.up()
    } else await start.dragTo(handle)
    await expect(target).toContainText('Alpha')
    const state: Snapshot = await (await page.request.get('/api/state')).json()
    const row = state.items.find(
      (x) => x.parent_id === owner && x.name === 'Alpha',
    )!
    expect(row.values[priority.id]).toBe(
      priority.options.find((o) => o.label === label)!.id,
    )
  }
  await view(page, 'gallery')
  const low = page.getByRole('region', { name: 'Low', exact: true })
  await low.locator('.gallery-add').click()
  await page.locator('#composer').fill('Added in low')
  await page.locator('#composer').press('Enter')
  await expect(low).toContainText('Added in low')
})
test('Mobile RTL toolbar and per-layout sizing fit the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await setup(page, 'he')
  await expect(tools(page)).toBeHidden()
  await page.getByRole('button', { name: 'הצגת סרגל הכלים' }).click()
  await groupBy(page, 'Priority', true)
  for (const name of ['list', 'table', 'board', 'gallery']) {
    await view(page, name)
    await actions(page, /^פריסה/)
    await expect(panel(page)).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320)
  }
})

test('Removing the last match keeps an active numeric filter until cleared', async ({
  page,
}) => {
  await setup(page)
  await view(page, 'table')
  await actions(page, /^Filter/)
  await panel(page).getByLabel('Filter field').selectOption({ label: 'Score' })
  await panel(page).getByLabel('Filter value').selectOption({ label: '0' })
  const score = page.getByLabel('Score · Beta', { exact: true })
  await score.fill('1')
  await score.press('Enter')
  await expect(page.locator('.no-matches')).toContainText('No matching items')
  await view(page, 'list')
  await expect(page.locator('main .tree-name')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear filter' }).click()
  await expect(page.locator('main .tree-name')).toHaveCount(4)
})

test('Hidden columns survive reorder and a trashed grouping field cannot capture a draft', async ({
  page,
}) => {
  await setup(page)
  await view(page, 'table')
  await actions(page, /^Visible fields/)
  await panel(page).getByLabel('Score', { exact: true }).uncheck()
  const heads = page.locator('th:not(:last-child)')
  await heads.last().dragTo(heads.nth(1))
  await expect(heads).toHaveText(['Name', 'Flag', 'Priority'])
  await panel(page).getByLabel('Score', { exact: true }).check()
  await expect(heads).toHaveText(['Name', 'Flag', /Score/, 'Priority'])
  await view(page, 'board')
  await groupBy(page, 'Priority')
  await page.getByLabel('Add to High').click()
  await page.locator('#composer').fill('Still here')
  await page.getByLabel('Edit lanes').click()
  await page
    .locator('dialog')
    .getByRole('button', { name: 'Move to trash' })
    .click()
  await expect(page.locator('dialog.modal')).toHaveCount(0)
  await expect(page.locator('.board-heading')).toHaveText(/All items/)
  await expect(page.locator('.compose .tag')).toHaveCount(0)
  await page.locator('#composer').press('Enter')
  await expect(page.locator('.board-grid')).toContainText('Still here')
})
test('Size changes ungrouped board cards and stays local to Board', async ({
  page,
}) => {
  await setup(page)
  await view(page, 'board')
  await actions(page, /^Layout/)
  const size = panel(page).getByLabel('Card size')
  await size.selectOption('small')
  const card = page.locator('.board-card').first()
  const h = await card.evaluate((el) => el.clientHeight)
  await size.selectOption('large')
  await expect
    .poll(() => card.evaluate((el) => el.clientHeight))
    .toBeGreaterThan(h)
  await view(page, 'gallery')
  await actions(page, /^Layout/)
  await expect(size).toHaveValue('normal')
  await view(page, 'board')
  await actions(page, /^Layout/)
  await expect(size).toHaveValue('large')
})

test('A preexisting status stays optional and sorted moves preserve manual order', async ({
  page,
}) => {
  const { owner } = await setup(page)
  await actions(page, /^Add field/)
  const modal = page.locator('dialog.modal')
  await modal.getByLabel('Field name').fill('Stage')
  await modal.getByLabel('Field type').selectOption('status')
  await modal.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(modal).toHaveCount(0)
  await view(page, 'board')
  await expect(page.locator('.board-heading')).toHaveText([/All items/])
  await page.locator('.board-move').first().click()
  await expect(page.locator('.lane-dialog')).not.toContainText('Move to lane')
  await page.keyboard.press('Escape')
  await groupBy(page, 'Stage')
  await actions(page, /^Sort/)
  await panel(page).getByRole('button', { name: 'Score' }).click()
  await page.locator('.board-move').first().click()
  await page.locator('.lane-dialog').getByText('Done', { exact: true }).click()
  await expect(page.getByRole('region', { name: 'Done' })).toContainText('Beta')
  const state: Snapshot = await (await page.request.get('/api/state')).json()
  expect(
    state.items
      .filter((i) => i.parent_id === owner)
      .sort((a, b) => a.position - b.position)
      .map((i) => i.name),
  ).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'])
  await groupBy(page, 'No grouping')
  await actions(page, /^Sort/)
  await panel(page).getByRole('button', { name: 'Manual order' }).click()
  await expect(page.locator('.board-name')).toHaveText([
    'Alpha',
    'Beta',
    'Gamma',
    'Delta',
  ])
})
test('A group plus preserves typed zero and false through creation and navigation', async ({
  page,
}) => {
  const { owner } = await setup(page)
  await view(page, 'board')
  for (const [label, dest] of [
    ['Score', '0'],
    ['Flag', 'No'],
  ]) {
    await groupBy(page, label)
    const group = page.getByRole('region', { name: dest, exact: true })
    await group.locator('.board-add').click()
    await expect(page.locator('#composer-lane')).toHaveText(dest)
    await page.locator('#composer').fill('New ' + label)
    await page.locator('#composer').press('Enter')
    await expect(group).toContainText('New ' + label)
    const state: Snapshot = await (await page.request.get('/api/state')).json()
    const f = state.fields.find(
      (x) => x.owner_id === owner && x.label === label,
    )!
    const row = state.items.find(
      (x) => x.parent_id === owner && x.name === 'New ' + label,
    )!
    expect(row.values[f.id]).toBe(label === 'Score' ? 0 : false)
  }
})

test('Toolbar collapses across layouts and reload without clearing the filter', async ({
  page,
}) => {
  await setup(page)
  await actions(page, /^Filter/)
  await panel(page).getByLabel('Filter field').selectOption({ label: 'Flag' })
  await panel(page).getByLabel('Filter value').selectOption({ label: 'Yes' })
  await actions(page, /^Filter/)
  const toggle = page.locator('.tools-toggle')
  await expect(toggle).toHaveAccessibleName('Hide toolbar')
  await toggle.click()
  await expect(tools(page)).toBeHidden()
  for (const v of ['table', 'gallery', 'board', 'list']) {
    await view(page, v)
    await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.surface [data-item]')).toHaveCount(1)
    await expect(page.locator('.surface [data-item]')).toContainText('Delta')
  }
  await page.reload()
  await expect(toggle).toHaveAccessibleName(/Show toolbar.*Filter active/)
  await expect(tools(page)).toBeHidden()
  await toggle.click()
  await expect(tools(page)).toContainText('Flag')
  await expect(panel(page)).toBeHidden()
  await page.reload()
  await expect(tools(page)).toBeVisible()
})

test('A new collection starts with the toolbar hidden in every layout', async ({
  page,
}) => {
  await setup(page)
  for (const v of ['list', 'table', 'board', 'gallery']) {
    await view(page, v)
    await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
    await expect(
      page.getByRole('button', { name: 'Show toolbar' }),
    ).toHaveAttribute('aria-expanded', 'false')
    await expect(tools(page)).toBeHidden()
  }
})

test('List aligns values, keeps counts next to names and remembers the field layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 850 })
  await setup(page)
  const rows = page.locator('main .tree-row')
  await rows.first().locator('.tree-name').click()
  await page.locator('#composer').fill('Child')
  await page.locator('#composer').press('Enter')
  await expect(page.locator('main .tree-name')).toHaveText('Child')
  await page.goBack()
  const first = rows.first()
  await expect(first.locator('.list-count')).toHaveText('1')
  await expect(first.locator('[title="Score"]')).toContainText('10 Score')
  await expect(rows.nth(1).locator('[title="Score"]')).toContainText('0 Score')
  const name = (await first.locator('.name-copy').boundingBox())!
  const count = (await first.locator('.list-count').boundingBox())!
  const score = (await first.locator('[title="Score"]').boundingBox())!
  expect(count.x - name.x - name.width).toBeLessThan(20)
  expect(
    Math.abs(score.y + score.height / 2 - name.y - name.height / 2),
  ).toBeLessThan(4)
  expect((await rows.last().locator('[title="Flag"]').boundingBox())!.x).toBe(
    (await first.locator('[title="Flag"]').boundingBox())!.x,
  )
  await first.locator('button.disclose').click()
  await expect(rows.nth(1)).toContainText('Child')
  await actions(page, /^Layout/)
  await panel(page).getByLabel('List details').selectOption('expanded')
  await expect(first.locator('.item-fields dt')).toHaveText([
    'Priority',
    'Score',
    'Flag',
  ])
  await panel(page).getByLabel('List details').selectOption('minimal')
  await page.reload()
  await expect(first.locator('.tree-name')).toHaveText('Alpha')
  await expect(first).not.toContainText('High')
  await view(page, 'gallery')
  await expect(page.locator('.gallery-card').first()).toContainText('High')
})
test('Narrow Hebrew lists reveal overflow fields on demand', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 750 })
  await setup(page, 'he')
  const row = page.locator('main .tree-row').first()
  const more = row.locator('.list-more')
  await expect(more).toHaveText('+3')
  await more.click()
  await expect(row.locator('.item-fields')).toContainText('High')
  await expect(page.locator('h1')).toHaveText('Review')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
  await more.click()
  await expect(row.locator('.item-fields')).toBeHidden()
})
