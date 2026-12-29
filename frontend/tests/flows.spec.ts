import { statusBoard } from './collection-tools'
import { test, expect, type Page } from '@playwright/test'
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
})
async function add(page: Page, name: string) {
  const input = page.locator('#composer')
  if (!(await input.isVisible())) await page.getByTestId('new').click()
  await input.fill(name)
  await input.press('Enter')
  await expect(
    page.locator('main').getByText(name, { exact: true }).first(),
  ).toBeVisible()
}
const view = (page: Page, name: string) =>
  page.locator('[data-view="' + name + '"]').click()
test('Capture, IME, navigation, reorder and trash', async ({ page }) => {
  const line = page.locator('#composer')
  await line.waitFor()
  await expect(page.locator('.nest-outline')).toHaveCSS('outline-style', 'none')
  await line.fill('University')
  await line.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(line).toHaveValue('University')
  await line.press('Enter')
  await line.blur()
  const root = page.locator('main').getByText('University', { exact: true })
  await expect(root).toHaveCount(1)
  await root.click()
  await add(page, 'Systems')
  await add(page, 'Algorithms')
  await page.reload()
  await expect(page.locator('h1')).toHaveText('University')
  await page
    .locator('main')
    .getByRole('button', { name: 'Algorithms', exact: true })
    .press('F2')
  await page.locator('.rename').press('Tab')
  expect(
    await page
      .locator('main [data-depth="1"] .tree-name')
      .first()
      .evaluate((el) => getComputedStyle(el, '::before').content),
  ).toBe('none')
  await expect(page.locator('main [data-depth="1"]')).toContainText(
    'Algorithms',
  )
  await page
    .locator('main')
    .getByRole('button', { name: 'Algorithms', exact: true })
    .press('F2')
  await page.locator('.rename').press('Shift+Tab')
  await expect(page.locator('main [data-depth="1"]')).toHaveCount(0)
  await page.locator('main').getByText('Systems', { exact: true }).click()
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('University')
  await page
    .locator('main [data-depth="0"] .tree-name')
    .last()
    .click({ button: 'right' })
  await page.getByRole('button', { name: 'Move to trash' }).click()
  await page.getByRole('button', { name: 'Trash', exact: true }).click()
  await page
    .getByRole('button', { name: 'Restore Algorithms', exact: true })
    .click()
  await expect(page.locator('main')).toContainText('Algorithms')
})
test('Numeric field, board, reload and drag', async ({ page }) => {
  await add(page, 'Project')
  await page.locator('main').getByText('Project', { exact: true }).click()
  await add(page, 'Draft')
  await view(page, 'table')
  await page
    .getByRole('button', { name: 'Add column', exact: true })
    .first()
    .click()
  await page.getByLabel('Field name').fill('Credits')
  await page.getByLabel('Field type').selectOption('number')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const value = page.getByLabel('Credits · Draft')
  await value.fill('0')
  await value.press('Tab')
  await view(page, 'board')
  await statusBoard(page)
  const card = page.locator('.board-card').first()
  await expect(card).toContainText('Draft')
  const source = await card.boundingBox(),
    dest = await page
      .locator('.board-lane:not([data-lane="unassigned"])')
      .nth(1)
      .boundingBox()
  if (!source || !dest) throw Error('missing lane')
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(dest.x + dest.width / 2, dest.y + 65, { steps: 22 })
  await page.mouse.up()
  await expect(page.locator('[data-lane="unassigned"]')).toHaveCount(0)
  await page.reload()
  await expect(card).toContainText('Draft')
  await view(page, 'table')
  await expect(value).toHaveValue('0')
})
test('A retired palette falls back to Ember until a new one is chosen', async ({
  page,
}) => {
  await page.evaluate(() => localStorage.setItem('nest-palette', 'Dusk'))
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.locator('.swatches [aria-pressed=true]')).toHaveText(
    'Ember',
  )
  await page.getByRole('button', { name: 'Onyx', exact: true }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'Onyx')
})
test('All palettes, RTL, compact layout and narrow viewport', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.locator('.modal')
  const original = ['Iris', 'Graphite', 'Ocean', 'Citrus', 'Ember', 'Lagoon']
  const neutrals = [
    'Onyx',
    'Charcoal',
    'Espresso',
    'Walnut',
    'Slate',
    'Midnight',
  ]
  for (const mode of ['Light', 'Dark']) {
    await dialog.getByText(mode, { exact: true }).click()
    const backgrounds = new Set<string>()
    for (const name of [...original, ...neutrals]) {
      const swatch = dialog.getByRole('button', { name, exact: true })
      await expect(swatch).toBeVisible()
      await swatch.click()
      await expect(swatch).toHaveAttribute('aria-pressed', 'true')
      const paper = await page
        .locator('html')
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      if (neutrals.includes(name)) expect(backgrounds.has(paper)).toBe(false)
      backgrounds.add(paper)
      const style = await page
        .locator('aside')
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(style).not.toBe('rgba(0, 0, 0, 0)')
    }
  }
  await dialog.getByText('Compact').click()
  await dialog.getByText('עברית').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 820 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width)
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'Midnight')
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
})
test('Lane creation, lost response, clear status and rejected drop', async ({
  page,
}) => {
  await add(page, 'Tasks')
  await page.locator('main').getByText('Tasks', { exact: true }).click()
  await view(page, 'board')
  await statusBoard(page)
  const lane = page.locator('.board-lane').filter({ hasText: 'In progress' })
  await lane.locator('.board-add').click()
  await add(page, 'Proof')
  await expect(lane).toContainText('Proof')
  await page.route(
    '**/api/board/drop',
    async (route) => {
      await route.fetch()
      await route.abort()
    },
    { times: 1 },
  )
  await lane.locator('.board-move').click()
  await page.locator('.lane-choice').getByText('Unassigned').click()
  const unset = page.locator('[data-lane="unassigned"]')
  await expect(unset).toContainText('Proof')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.route(
    '**/api/board/drop',
    (route) => route.fulfill({ status: 409, json: { detail: 'conflict' } }),
    { times: 1 },
  )
  await unset.locator('.board-move').click()
  await page.locator('.lane-choice').getByText('Done', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('changed elsewhere')
  await expect(unset).toContainText('Proof')
  await page.reload()
  await expect(unset).toContainText('Proof')
})
test('Recover an unsaved name and reconcile an interrupted response', async ({
  page,
}) => {
  const input = page.locator('#composer')
  await page.route('**/api/items', (route) => route.abort(), { times: 1 })
  await input.fill('Keep this draft')
  await input.press('Enter')
  await expect(input).toHaveValue('Keep this draft')
  await page.route(
    '**/api/items',
    async (route) => {
      await route.fetch()
      await route.abort()
    },
    { times: 1 },
  )
  await input.press('Enter')
  await expect(
    page.locator('main .tree-name').filter({ hasText: 'Keep this draft' }),
  ).toHaveCount(1)
  await page.reload()
  await expect(
    page.locator('main .tree-name').filter({ hasText: 'Keep this draft' }),
  ).toHaveCount(1)
})
test('Hebrew course, table scope, real tree drag and nested board', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('dialog').getByText('עברית').click()
  await page.keyboard.press('Escape')
  await add(page, 'אוניברסיטה')
  await page.locator('main').getByText('אוניברסיטה', { exact: true }).click()
  const composer = page.locator('#composer')
  await expect(composer).toHaveAttribute('placeholder', 'הוספת פריט')
  await add(page, 'מערכות הפעלה')
  await expect(composer).toHaveAttribute('placeholder', 'שם הפריט הבא')
  await add(page, 'מעבדה xv6')
  await composer.press('Escape')
  await expect(composer).toHaveCount(0)
  const rows = page.locator('main .tree-row')
  await rows.last().dragTo(rows.first())
  await expect(page.locator('main [data-depth="1"]')).toContainText('מעבדה')
  await view(page, 'table')
  await page
    .getByRole('button', { name: 'הוספת עמודה', exact: true })
    .first()
    .click()
  await page.getByLabel('שם השדה').fill('נקודות')
  await page.getByLabel('סוג השדה').selectOption('number')
  await page.getByRole('button', { name: 'שמירה', exact: true }).click()
  await expect(page.locator('table')).toContainText('נקודות')
  await page.locator('table .item-link').first().click()
  await view(page, 'board')
  await statusBoard(page, true)
  await page.locator('.board-move').click()
  await page.locator('.lane-choice').getByText('בתהליך').click()
  await expect(page.getByRole('region', { name: 'בתהליך' })).toContainText(
    'מעבדה',
  )
  await view(page, 'table')
  await expect(page.locator('table')).not.toContainText('נקודות')
  await expect(page.locator('table select option:checked')).toHaveText('בתהליך')
})

test('Composer plus prompts for a name and saves one item in the current table', async ({
  page,
}) => {
  await view(page, 'list')
  await add(page, 'Quick add collection')
  await page
    .locator('main .tree-name')
    .filter({ hasText: 'Quick add collection' })
    .click()
  await view(page, 'table')
  await page.locator('.table-actions .btn').first().click()
  const input = page.locator('#composer')
  const plus = page.getByRole('button', { name: 'Add item by name' })
  await input.fill('   ')
  await plus.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute(
    'placeholder',
    'Enter a name to add an item',
  )
  await expect(page.locator('tbody tr')).toHaveCount(0)
  await input.fill('  New lecture  ')
  await plus.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('tbody .item-link')).toHaveText('New lecture')
  await page.getByTestId('new').click()
  await input.fill('תרגיל שני')
  await page.getByRole('button', { name: 'Add item', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await input.fill('Third lecture')
  await input.press('Enter')
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await input.press('Escape')
  await expect(page.locator('.table-actions .btn').first()).toBeVisible()
  await page.reload()
  await expect(page.locator('tbody .item-link')).toHaveText([
    'New lecture',
    'תרגיל שני',
    'Third lecture',
  ])
})
