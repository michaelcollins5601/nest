import { statusBoard } from './collection-tools'
import { expect, test, type Page } from '@playwright/test'

async function add(page: Page, name: string) {
  const line = page.locator('#composer')
  await line.fill(name)
  await line.press('Enter')
  const row = page.locator('main .tree-name').filter({ hasText: name })
  await expect(row).toBeVisible()
  return row
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  await page.locator('[data-view="list"]').click()
})

test('Renaming keeps keyboard focus in the same tree', async ({ page }) => {
  const root = await add(page, 'Keyboard outline')
  const nav = page
    .locator('aside .tree-name')
    .filter({ hasText: 'Keyboard outline' })
  await nav.press('F2')
  await page.locator('aside .rename').fill('Keyboard outline updated')
  await page.keyboard.press('Enter')
  await expect(nav).toHaveText('Keyboard outline updated')
  await expect(nav).toBeFocused()
  await root.press('F2')
  await page.locator('main .rename').fill('Cancelled')
  await page.keyboard.press('Escape')
  await expect(root).toBeFocused()
  await expect(root).toHaveText('Keyboard outline updated')
})

test('Draft recovery stays inside the phone and restores the full name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const line = page.locator('#composer')
  await page.route('**/api/items', (route) => route.abort(), { times: 1 })
  const longName = 'draft'.repeat(42)
  await line.fill(longName)
  await line.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await line.fill('Another draft')
  const recover = page.getByRole('button', { name: /Recover draft/ })
  await expect(recover).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
  await recover.click()
  await expect(line).toHaveValue(longName)
  await expect(line).toBeFocused()
  await recover.click()
  await expect(line).toHaveValue('Another draft')
})

test('Moving to a long destination keeps both the button and the selected path usable', async ({
  page,
}) => {
  await (await add(page, 'Move actions')).click()
  const destination = 'Milestone pages '.repeat(12).trim()
  const folder = await add(page, destination)
  const row = await add(page, 'Move this entry')
  await page
    .locator('aside .tree-row')
    .filter({ hasText: 'Move actions' })
    .locator('button.disclose')
    .click()
  const nav = page.locator('aside .tree-name').filter({ hasText: destination })
  await expect(nav).toHaveAttribute('title', destination)
  expect((await nav.boundingBox())!.height).toBeLessThan(64)
  await page.setViewportSize({ width: 320, height: 568 })
  await row.press('Shift+F10')
  const target = page.getByLabel('Destination')
  await target.selectOption({ label: 'Move actions / ' + destination })
  const move = page.getByRole('button', { name: 'Move', exact: true })
  expect((await move.boundingBox())!.width).toBeGreaterThan(48)
  expect((await target.boundingBox())!.height).toBeLessThan(60)
  await move.click()
  await expect(row).toHaveCount(0)
  await folder.click()
  await expect(row).toBeVisible()
})

test('A long lane label leaves room to type and the editor still fits a phone', async ({
  page,
}) => {
  await (await add(page, 'Lane capture')).click()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('[data-view="board"]').click()
  await statusBoard(page)
  await page.getByRole('button', { name: 'Edit lanes' }).click()
  const label =
    'In progress awaiting approval from the editorial team for publication'
  await page.getByLabel('Option 1').fill(label)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const lane = page.getByRole('region', { name: label })
  await lane.locator('.board-add').click()
  const line = page.locator('#composer')
  await expect(line).toBeFocused()
  expect((await line.boundingBox())!.width).toBeGreaterThan(145)
  await line.fill('Feature')
  await line.press('Enter')
  await lane.locator('.board-card').click({ button: 'right' })
  const status = page.getByLabel('Status', { exact: true })
  expect((await status.boundingBox())!.height).toBeLessThan(60)
  await status.selectOption({ label: 'Done' })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Done' })).toContainText(
    'Feature',
  )
})

test('The emoji picker fits landscape and Hebrew notes align with English titles', async ({
  page,
}) => {
  const row = await add(page, 'Landscape example')
  await page.setViewportSize({ width: 640, height: 330 })
  await row.press('Shift+F10')
  await page.getByRole('button', { name: 'Icon', exact: true }).click()
  const clear = page.getByRole('button', { name: 'Clear icon' })
  await expect.soft(clear).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: '📚' }).click()
  await page.getByLabel('Notes', { exact: true }).fill('הערה')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const entry = page
    .locator('main .outline-entry')
    .filter({ hasText: 'Landscape example' })
  await expect(entry.locator('.inline-note')).toHaveText('הערה')
  const edges = await entry
    .locator('.name-copy > bdi, .inline-note > bdi')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = document.createRange()
        r.selectNodeContents(node)
        return r.getBoundingClientRect().left
      }),
    )
  expect(edges[0]).toBeCloseTo(edges[1], 0)
})
