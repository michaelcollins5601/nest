import { statusBoard, groupBy } from './collection-tools'
import { expect, test, type Page } from '@playwright/test'

async function openCollection(page: Page, name: string) {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('nest-lang', 'en'))
  await page.reload()
  await page.locator('[data-view=list]').click()
  const line = page.locator('#composer')
  await line.fill(name)
  await line.press('Enter')
  await page.locator('main .tree-name').filter({ hasText: name }).click()
  await expect(page.locator('h1')).toHaveText(name)
  return line
}

test('Long notes stay inside board lanes and keep move and add controls usable', async ({
  page,
}) => {
  const line = await openCollection(page, 'Production calendar')
  await line.fill('Publish the timetable')
  await line.press('Enter')
  await page.locator('main .tree-name').click({ button: 'right' })
  const modal = page.locator('dialog.modal')
  const save = modal.getByRole('button', { name: 'Save', exact: true })
  await modal.getByLabel('Notes').fill('A long board note. '.repeat(24))
  await save.click()
  await page.locator('[data-view=board]').click()
  await statusBoard(page)
  await page.getByLabel('Edit lanes').click()
  const label = 'ממתין לאישור '.repeat(5).trim()
  await modal.getByLabel('Option 2').fill(label)
  await save.click()
  const move = page.locator('.board-move')
  await expect(move).toBeVisible()
  for (const lang of ['en', 'he']) {
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    await expect(move).toBeVisible()
    for (const width of [1280, 980, 640, 320]) {
      await page.setViewportSize({ width, height: 800 })
      await expect
        .poll(() =>
          page
            .locator('.board-lane')
            .evaluateAll((lanes) =>
              lanes.every((lane) => lane.scrollWidth <= lane.clientWidth + 1),
            ),
        )
        .toBe(true)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)
    }
  }
  await move.press('Enter')
  await expect(page.locator('.lane-dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(move).toBeFocused()
  await move.press('Enter')
  await page.locator('.lane-choice').getByText(label).click()
  const lane = page.getByRole('region', { name: label })
  await expect(lane.locator('.board-move')).toBeFocused()
  await lane.locator('.board-add').click()
  await expect(line).toBeFocused()
  expect(await line.evaluate((el) => el.clientWidth)).toBeGreaterThan(80)
  await line.fill('Check seating')
  await line.press('Enter')
  await expect(lane).toContainText('Check seating')
})

test('Regrouping or archiving a lane keeps the draft without a stale status', async ({
  page,
}) => {
  const line = await openCollection(page, 'Venue workflow')
  const board = page.locator('[data-view=board]')
  await board.click()
  await statusBoard(page)
  await expect(page.locator('.board-grid')).toBeVisible()
  await page.locator('[data-view=gallery]').click()
  await page.getByRole('button', { name: 'Add field', exact: true }).click()
  const modal = page.locator('dialog.modal')
  await modal.getByLabel('Field name').fill('Approval')
  await modal.getByLabel('Field type').selectOption('status')
  const save = modal.getByRole('button', { name: 'Save', exact: true })
  await save.click()
  await board.click()
  const tag = page.locator('.compose .tag')
  await page.getByLabel('Add to Done').click()
  await line.fill('Print tickets')
  await groupBy(page, 'Approval')
  await expect(line).toHaveValue('Print tickets')
  await expect(tag).toHaveCount(0)
  await page.getByLabel('Add to To do').click()
  await expect(tag).toHaveText('To do')
  await page.getByLabel('Edit lanes').click()
  await modal.getByLabel('Archive To do').click()
  await save.click()
  await expect(tag).toHaveCount(0)
  await expect(line).toHaveValue('Print tickets')
  await line.press('Enter')
  await expect(page.locator('[data-lane=unassigned]')).toContainText(
    'Print tickets',
  )
})

test('Gallery keeps its toolbar steady when toggling fields and restores card focus', async ({
  page,
}) => {
  const line = await openCollection(page, 'Stage crew')
  await line.fill('Check lighting')
  await line.press('Enter')
  await expect(page.locator('main .tree-name')).toHaveText('Check lighting')
  await page.locator('[data-view=board]').click()
  await statusBoard(page)
  await expect(page.locator('.board-card')).toBeVisible()
  await page.locator('[data-view=gallery]').click()
  await page.setViewportSize({ width: 320, height: 760 })
  const controls = page.locator('.collection-tools')
  const visibility = controls.getByRole('button', { name: 'Visible fields' })
  const add = controls.getByRole('button', { name: 'Add field' })
  await expect(visibility).toBeVisible()
  const before = await add.boundingBox()
  expect((await visibility.boundingBox())?.height).toBe(before?.height)
  await visibility.press('Space')
  await expect(
    controls.getByRole('checkbox', { name: 'Status', exact: true }),
  ).toBeChecked()
  expect(await add.boundingBox()).toEqual(before)
  await visibility.press('Space')
  await expect(
    controls.getByRole('checkbox', { name: 'Status', exact: true }),
  ).toBeHidden()
  const card = page.locator('.gallery-card')
  await card.click({ position: { x: 12, y: 90 } })
  await expect(page.locator('h1')).toHaveText('Check lighting')
  await page.goBack()
  await expect(card.locator('.gallery-heading button')).toBeFocused()
})
