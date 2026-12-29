import { statusBoard } from './collection-tools'
import { expect, test } from '@playwright/test'

test('Right-click edits a single item across the tree, table, board and sidebar', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const main = page.locator('main')
  const line = page.locator('#composer')
  const dialog = page.locator('dialog:visible')
  const name = dialog.getByLabel('Name', { exact: true })
  const save = dialog.getByRole('button', { name: 'Save', exact: true })
  await line.fill('Context test')
  await line.press('Enter')
  await main.getByText('Context test', { exact: true }).click()
  await line.fill('Original')
  await line.press('Enter')
  await main.locator('.tree-name').click({ button: 'right' })
  await name.fill('רשימה xv6')
  await dialog.getByLabel('Notes', { exact: true }).fill('First draft')
  await dialog.getByRole('button', { name: 'Icon', exact: true }).click()
  const custom = dialog.getByLabel('Custom icon')
  await custom.fill('📚')
  await custom.press('Enter')
  await save.click()
  await expect(main.locator('.tree-row')).toContainText('First draft')
  await expect(main.locator('.tree-row')).toContainText('📚')
  await page.locator('[data-view="table"]').click()
  await main.getByRole('button', { name: 'Add column', exact: true }).click()
  await dialog.getByLabel('Field name').fill('Points')
  await dialog.getByLabel('Field type').selectOption('number')
  await save.click()
  await main.locator('.item-link').click({ button: 'right' })
  await expect(name).toHaveValue('רשימה xv6')
  await name.fill('Scored')
  await dialog.getByLabel('Points').fill('0')
  await save.click()
  await expect(main.getByLabel('Points · Scored')).toHaveValue('0')
  await page.locator('[data-view="board"]').click()
  await statusBoard(page)
  await main.locator('.board-open').click({ button: 'right' })
  await name.fill('Final name')
  await dialog.getByLabel('Notes', { exact: true }).fill('Reviewed')
  await dialog
    .getByLabel('Status', { exact: true })
    .selectOption({ label: 'Done' })
  await save.click()
  await expect(main.getByRole('region', { name: 'Done' })).toContainText(
    'Final name',
  )
  await page.reload()
  await expect(main.locator('.board-card .note-line')).toHaveText('Reviewed')
  const branch = page
    .locator('aside .tree-row')
    .filter({ hasText: 'Context test' })
  await branch.locator('button[aria-expanded=false]').click()
  await page
    .locator('aside .tree-row')
    .filter({ hasText: 'Final name' })
    .locator('.tree-name')
    .click({ button: 'right' })
  await expect(name).toHaveValue('Final name')
  await expect(dialog.getByLabel('Points')).toHaveValue('0')
  await name.fill('Discarded')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(main.locator('.board-card')).toContainText('Final name')
})

test('Emoji picker saves and clears the same icon across views and search', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const main = page.locator('main')
  const dialog = page.locator('dialog:visible')
  const line = page.locator('#composer')
  const switchTo = (view: string) =>
    page.locator('[data-view="' + view + '"]').click()
  const save = dialog.getByRole('button', { name: 'Save', exact: true })
  const edit = main.locator(
    '.surface .tree-name,.surface .gallery-heading button',
  )
  const icon = dialog.getByRole('button', { name: 'Icon', exact: true })
  await switchTo('list')
  await line.fill('Icon collection')
  await line.press('Enter')
  await main.getByText('Icon collection', { exact: true }).click()
  await line.fill('Icon sample')
  await line.press('Enter')
  await edit.click({ button: 'right' })
  await icon.click()
  await expect(icon).toBeFocused()
  expect(
    await icon.evaluate((el) => el.matches('input,textarea,[contenteditable]')),
  ).toBe(false)
  await expect(icon).toHaveAttribute('aria-expanded', 'true')
  await icon.press('Escape')
  await expect(icon).toHaveAttribute('aria-expanded', 'false')
  await icon.press('Space')
  await dialog.getByRole('button', { name: '🚀' }).click()
  await expect(icon).toHaveText('🚀')
  await save.click()
  await expect(main.locator('.tree-row')).toContainText('🚀')
  await page.reload()
  await expect(main.locator('.tree-row')).toContainText('🚀')
  for (const [view, selector] of [
    ['table', '.item-link'],
    ['board', '.board-card'],
    ['gallery', '.gallery-card'],
  ]) {
    await switchTo(view)
    await expect(main.locator(selector)).toContainText('🚀')
  }
  await page.keyboard.press('Control+k')
  await dialog.getByLabel('Search by name').fill('Icon sample')
  await expect(dialog.locator('.result')).toContainText('🚀')
  await page.keyboard.press('Escape')
  await edit.click({ button: 'right' })
  await icon.click()
  await dialog.getByRole('button', { name: 'Clear icon' }).click()
  await expect(icon).toHaveText('📁')
  await save.click()
  await expect(main.locator('.gallery-card')).not.toContainText('🚀')
  await page.reload()
  await expect(main.locator('.gallery-card')).toContainText('Icon sample')
  await expect(main.locator('.gallery-card')).not.toContainText('🚀')
})
