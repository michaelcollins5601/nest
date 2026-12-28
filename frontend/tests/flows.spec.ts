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
    .getByText('Algorithms', { exact: true })
    .press('F2')
  await page.locator('.rename').press('Tab')
  await expect(page.locator('main [data-depth="1"]')).toContainText(
    'Algorithms',
  )
  await page
    .locator('main')
    .getByText('Algorithms', { exact: true })
    .press('F2')
  await page.locator('.rename').press('Shift+Tab')
  await expect(page.locator('main [data-depth="1"]')).toHaveCount(0)
  await page.locator('main').getByText('Systems', { exact: true }).click()
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('University')
  await page.locator('main [data-depth="0"] .more').last().click()
  await page.getByRole('button', { name: 'Move to trash' }).click()
  await page.getByRole('button', { name: 'Trash', exact: true }).click()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.locator('main')).toContainText('Algorithms')
})
test('Numeric field, board, reload and drag', async ({ page }) => {
  await add(page, 'Project')
  await page.locator('main').getByText('Project', { exact: true }).click()
  await add(page, 'Draft')
  await view(page, 'table')
  await page
    .getByRole('button', { name: 'Add field', exact: true })
    .first()
    .click()
  await page.getByLabel('Field name').fill('Credits')
  await page.getByLabel('Field type').selectOption('number')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const value = page.getByLabel('Credits · Draft')
  await value.fill('0')
  await value.press('Tab')
  await view(page, 'board')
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
