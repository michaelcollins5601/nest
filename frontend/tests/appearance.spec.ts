import { statusBoard } from './collection-tools'
import { expect, test } from '@playwright/test'

test('History, title editing, keyboard focus and settings placement', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const line = page.locator('#composer')
  await line.fill('History demo')
  await line.press('Enter')
  await page
    .locator('main .tree-name')
    .filter({ hasText: 'History demo' })
    .click()
  const title = page.locator('h1 button')
  await title.click()
  await page.getByLabel('Name', { exact: true }).fill('Changed title')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(title).toHaveText('Changed title')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(title).toHaveText('History demo')
  await page.keyboard.press('Control+Shift+z')
  await expect(title).toHaveText('Changed title')
  await line.focus()
  await line.pressSequentially('Typing')
  await page.keyboard.press('Control+z')
  await expect(title).toHaveText('Changed title')
  await page.keyboard.press('Control+k')
  const search = page.getByPlaceholder('Search by name')
  await search.fill('CHANGED TITLE')
  await expect(page.locator('.matches .result')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(line).toBeFocused()
  await expect(page.locator('nav .lucide-settings')).toHaveCount(0)
  await expect(page.locator('.foot .lucide-settings')).toHaveCount(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width)
    await expect(title).toBeVisible()
  }
})
test('Export and confirmed import use a disposable workspace', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const settings = page.locator('.foot button').last()
  await settings.click()
  const download = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  const path = await (await download).path()
  await page.keyboard.press('Escape')
  await page.locator('#composer').fill('Removed by confirmed import')
  await page.locator('#composer').press('Enter')
  await expect(page.locator('main')).toContainText(
    'Removed by confirmed import',
  )
  await settings.click()
  await page.locator('input[type=file]').setInputFiles(path)
  await expect(page.locator('main')).toContainText(
    'Removed by confirmed import',
  )
  await page.getByText('Confirm replacement').click()
  await expect(page.locator('.modal')).toHaveCount(0)
  await expect(page.locator('#composer')).toBeVisible()
  await expect(page.locator('main')).not.toContainText(
    'Removed by confirmed import',
  )
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeDisabled()
})

test('Themed field menus and calendar in cells and editor', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const input = page.locator('#composer')
  await input.fill('Calendar test')
  await input.press('Enter')
  await page
    .locator('main .tree-name')
    .filter({ hasText: 'Calendar test' })
    .click()
  await input.fill('Read')
  await input.press('Enter')
  await page.locator('main .tree-row').first().waitFor()
  await page.locator('[data-view="board"]').click()
  await statusBoard(page)
  await page.locator('.board-card').first().waitFor()
  await page.locator('[data-view="table"]').click()
  const status = page.locator('.choice select')
  await expect(status).toHaveCSS('appearance', 'base-select')
  const display = status.locator('selectedcontent')
  const clear = status.locator('option[value=""]')
  await expect(display).toHaveText('')
  await status.click()
  await expect(page.locator('select:open')).toHaveCount(1)
  await expect(clear).toBeHidden()
  await status.getByRole('option', { name: 'To do' }).click()
  await expect(display).toHaveText('To do')
  await expect(status).toBeEnabled()
  await status.click()
  await status.getByRole('option', { name: 'Clear selection' }).click()
  await expect(status).toBeEnabled()
  await expect(display).toHaveText('')
  await page.reload()
  await expect(display).toHaveText('')
  await page.getByRole('button', { name: 'Add column', exact: true }).click()
  await page.getByLabel('Field name').fill('Due')
  await page.getByLabel('Field type').selectOption('date')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const trigger = page.locator('table .date-trigger')
  await trigger.click()
  const calendar = page.locator('.calendar:popover-open')
  await calendar.getByLabel('Next month').click()
  await calendar.locator('button[data-day$="-15"]').click()
  await expect(trigger).toContainText('15/')
  await page.reload()
  await expect(trigger).toContainText('15/')
  await page.locator('tbody .item-link').press('Shift+F10')
  await page.locator('.modal .date-trigger').click()
  await calendar.getByText('Clear', { exact: true }).click()
  await page.locator('.modal').getByText('Save', { exact: true }).click()
  await expect(trigger).toContainText('Set date')
})

test('Workspace links highlight without shifting in both directions', async ({
  page,
}) => {
  for (const lang of ['he', 'en']) {
    await page.goto('/')
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    for (const selector of [
      '.space-name > button:first-child',
      'nav .workspace-home',
    ]) {
      const link = page.locator(selector)
      await page.mouse.move(5, 5)
      await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      const box = await link.boundingBox()
      const reference = page.locator('aside .foot button').first()
      await reference.hover()
      const neutral = await reference.evaluate(async (el) => {
        await Promise.all(
          el.getAnimations().map((animation) => animation.finished),
        )
        return getComputedStyle(el).backgroundColor
      })
      await link.hover()
      await expect(link).toHaveCSS('background-color', neutral)
      await expect(link).toHaveCSS(
        'color',
        await page.locator('body').evaluate((el) => getComputedStyle(el).color),
      )
      expect(await link.boundingBox()).toEqual(box)
      await link.click()
      await expect(page).toHaveURL(/\/$/)
    }
  }
})

test('Empty Hebrew controls start on the right and switch with typed content', async ({
  page,
}) => {
  await page.goto('/')
  const line = page.locator('#composer')
  await expect(line).toHaveCSS('direction', 'rtl')
  await line.fill('דוגמה')
  await line.press('Enter')
  await page.locator('main .tree-name').filter({ hasText: 'דוגמה' }).click()
  await page.locator('h1 button').click()
  await expect(page.locator('dialog textarea')).toHaveCSS('direction', 'rtl')
  await page.keyboard.press('Escape')
  await page.locator('[data-view="table"]').click()
  await page.getByRole('button', { name: 'הוספת עמודה', exact: true }).click()
  const field = page.getByPlaceholder('למשל, נקודות זכות')
  await expect(field).toHaveCSS('direction', 'rtl')
  await expect(field).toHaveCSS('text-align', 'start')
  await field.fill('Credits')
  await expect(field).toHaveCSS('direction', 'ltr')
  await field.fill('נקודות זכות')
  await expect(field).toHaveCSS('direction', 'rtl')
  await field.clear()
  await page.locator('dialog select').first().selectOption('select')
  await expect(page.locator('.option-edit input').first()).toHaveCSS(
    'direction',
    'rtl',
  )
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await expect(page.locator('dialog input').first()).toHaveCSS(
    'direction',
    'rtl',
  )
})

test('Numeric values follow the interface alignment without reversing signed decimals', async ({
  page,
}) => {
  await page.goto('/')
  const line = page.locator('#composer')
  await line.fill('מספרים')
  await line.press('Enter')
  await page.locator('main .tree-name').filter({ hasText: 'מספרים' }).click()
  await line.fill('קורס')
  await line.press('Enter')
  await page.locator('[data-view=table]').click()
  await page.getByRole('button', { name: 'הוספת עמודה', exact: true }).click()
  await page.getByLabel('שם השדה').fill('ציון')
  await page.getByLabel('סוג השדה').selectOption('number')
  await page.getByRole('button', { name: 'שמירה', exact: true }).click()
  await page.locator('th:last-child button').click()
  await page.getByLabel('שם השדה').fill('כמות')
  await page.getByRole('button', { name: 'שמירה', exact: true }).click()
  const quantity = page.locator('tbody input[type=text]')
  await quantity.fill('0')
  await expect(quantity).toHaveCSS('text-align', 'right')
  await quantity.press('Tab')
  await expect(quantity).toBeEditable()
  const cell = page.locator('tbody input[type=number]')
  await expect(page.locator('th .numeric-hint')).toHaveText('123')
  await expect(cell).toHaveCSS('text-align', 'right')
  await cell.fill('-9.25')
  await expect(cell).toHaveCSS('text-align', 'right')
  await expect(cell).toHaveCSS('direction', 'ltr')
  await cell.press('Tab')
  await expect(cell).toBeEditable()
  await page.locator('.item-link').click({ button: 'right' })
  const amount = page.getByRole('dialog').getByLabel('כמות', { exact: true })
  await expect(amount).toHaveValue('0')
  await expect(amount).toHaveCSS('text-align', 'right')
  const editor = page.locator('dialog input[type=number]')
  await expect(editor).toHaveValue('-9.25')
  await expect(editor).toHaveCSS('text-align', 'right')
  await page.evaluate(() => localStorage.setItem('nest-lang', 'en'))
  await page.reload()
  await expect(cell).toHaveValue('-9.25')
  await expect(cell).toHaveCSS('text-align', 'left')
  await expect(quantity).toHaveValue('0')
  await expect(quantity).toHaveCSS('text-align', 'left')
})

test('Add field focus follows the outer table corner in both directions', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#composer').fill('Table corners')
  await page.locator('#composer').press('Enter')
  await page
    .locator('main .tree-name')
    .filter({ hasText: 'Table corners' })
    .click()
  await page.locator('[data-view=table]').click()
  const cell = page.locator('th:last-child')
  for (const lang of ['he', 'en']) {
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    await cell.locator('button').click()
    await page.keyboard.press('Escape')
    await expect(cell.locator('button')).toBeFocused()
    await expect(cell).toHaveCSS('outline-style', 'solid')
    await expect(cell).toHaveCSS(
      lang === 'he' ? 'border-top-left-radius' : 'border-top-right-radius',
      '11px',
    )
  }
})
