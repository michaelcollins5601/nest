import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Snapshot } from '../src/shared'

const longText = 'QuarterlyReview'.repeat(10)

async function table(page: Page) {
  let state: Snapshot = await (await page.request.get('/api/state')).json()
  async function write(path: string, data: object, method = 'POST') {
    const response = await page.request.fetch('/api' + path, {
      method,
      data,
      headers: { 'If-Match': String(state.revision) },
    })
    expect(response.ok()).toBeTruthy()
    state = await response.json()
  }
  const owner = randomUUID(),
    item = randomUUID()
  await write('/items', { name: 'Field controls', id: owner })
  await write('/items', { name: longText, parent_id: owner, id: item })
  await write('/views/' + owner, { kind: 'table', lang: 'en' }, 'PUT')
  await write('/fields', { kind: 'date', owner_id: owner, label: 'Due' })
  for (const kind of ['select', 'multi']) {
    await write('/fields', {
      kind,
      owner_id: owner,
      label: kind === 'select' ? longText : 'Tags',
      options: [{ label: longText }, { label: 'Short' }],
    })
    const field = state.fields.find(
      (f) => f.owner_id === owner && f.kind === kind,
    )!
    const option = field.options[0].id
    await write(
      '/items/' + item + '/values/' + field.id,
      { value: kind === 'select' ? option : [option] },
      'PUT',
    )
  }
  await page.goto('/items/' + owner)
  return { owner, write }
}

test('Long choices, field headers, and archive actions stay inside the table on mobile', async ({
  page,
}) => {
  await table(page)
  await page.setViewportSize({ width: 320, height: 650 })
  for (const lang of ['he', 'en']) {
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    await expect(page.locator('table')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    expect
      .soft((await page.locator('thead').boundingBox())!.height)
      .toBeLessThan(75)
    expect
      .soft((await page.locator('tbody tr').boundingBox())!.height)
      .toBeLessThan(110)
    expect
      .soft(
        await page
          .locator('.choice select')
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      )
      .toBeLessThanOrEqual(1)
    expect
      .soft((await page.locator('.many-chip button').boundingBox())!.width)
      .toBeGreaterThanOrEqual(24)
  }
  await page.locator('.many-chip button').click()
  await expect(page.locator('.many-chip')).toHaveCount(0)
  await page.locator('th[data-kind=select] button').click()
  await page.getByRole('button', { name: 'Move to trash', exact: true }).click()
  await expect(page.locator('.choice select')).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('Archived fields')
  await page.getByLabel('Show sidebar').click()
  await expect(page.getByRole('button', { name: 'Field archive' })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Trash', exact: true }).click()
  const archive = page.getByRole('dialog', { name: 'Trash' })
  await expect(
    archive.getByRole('button', { name: 'Fields', exact: true }),
  ).toHaveCount(0)
  await expect(archive.getByText(longText, { exact: true })).toBeVisible()
  expect(await archive.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
  await archive.getByRole('button', { name: 'Restore ' + longText }).click()
  await expect(archive.getByText(longText)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.choice select')).toBeVisible()
})

test('Open date picker remains usable after a viewport resize', async ({
  page,
}) => {
  await table(page)
  const trigger = page.locator('table .date-trigger')
  await trigger.click()
  const calendar = page.locator('.calendar:popover-open')
  await expect(calendar).toBeInViewport({ ratio: 1 })
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 640, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(calendar).toBeInViewport({ ratio: 1, timeout: 1600 })
    await expect(calendar.locator('.cal-foot')).toBeInViewport({
      ratio: 1,
      timeout: 1600,
    })
  }
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(trigger).toContainText(/\d+\/\d+\/\d+/)
})

test('Keyboard rename returns focus to the item on cancel or save', async ({
  page,
}) => {
  await table(page)
  const item = page.locator('table .item-link')
  for (const key of ['Escape', 'Enter']) {
    await item.press('F2')
    const input = page.locator('td:first-child input')
    await input.fill('Rename')
    await input.press(key)
    await expect(item).toHaveText(key === 'Escape' ? longText : 'Rename')
    await expect(item).toBeFocused({ timeout: 1800 })
  }
})

test('Table keyboard focus is visible past the frozen column with a single outline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await table(page)
  await page.locator('th button').first().focus()
  for (let i = 0; i < 8; i++) {
    const focused = page.locator('table :focus')
    expect
      .soft(
        await focused.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return el.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        }),
      )
      .toBe(true)
    expect
      .soft(
        await focused.evaluate(
          (el) =>
            [el, el.closest('td,th')!].filter(
              (node) => getComputedStyle(node).outlineStyle !== 'none',
            ).length,
        ),
      )
      .toBe(1)
    await page.keyboard.press('Tab')
  }
})

test('Field editor focuses an added option and checkboxes have a full touch target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 710 })
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await table(page)
  await page.locator('th:last-child button').click()
  await page.getByLabel('Field name').fill('Approved')
  await page.getByLabel('Field type').selectOption('select')
  await page.getByRole('button', { name: 'Add option' }).click()
  await expect.soft(page.getByLabel('Option 2')).toBeFocused({ timeout: 1200 })
  await page.getByLabel('Field type').selectOption('checkbox')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const box = page.locator('table input[type=checkbox]')
  const width = await box.evaluate(
    (el) =>
      ((el as HTMLInputElement).labels?.[0] ?? el).getBoundingClientRect()
        .width,
  )
  expect(width).toBeGreaterThanOrEqual(44)
  await box.check()
  await page.locator('.check-cell button').click()
  await expect(box).toHaveJSProperty('indeterminate', true)
})

test('One Trash list shows both kinds and deleting fields leaves items intact', async ({
  page,
}) => {
  const { owner, write } = await table(page)
  const item = randomUUID()
  await write('/items', { id: item, parent_id: owner, name: 'Draft for trash' })
  await write('/items/' + item + '/trash', {})
  await page.reload()
  const date = page.locator('th[data-kind=date] button')
  await date.click()
  await page
    .getByRole('button', { name: 'העברה לסל המחזור', exact: true })
    .click()
  await expect(date).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('שדות בארכיון')
  await expect(page.getByRole('button', { name: 'ארכיון שדות' })).toHaveCount(0)
  const open = page.getByRole('button', { name: 'סל מחזור', exact: true })
  await open.click()
  const dialog = page.getByRole('dialog', { name: 'סל מחזור' })
  await expect(
    dialog.getByRole('button', { name: /^(שדות|פריטים)$/ }),
  ).toHaveCount(0)
  const list = dialog.getByRole('list')
  const draft = list
    .getByRole('listitem')
    .filter({ hasText: 'Draft for trash' })
  const due = list.getByRole('listitem').filter({ hasText: 'Due' })
  await expect(draft).toContainText('פריט')
  await expect(due).toContainText('שדה')
  await expect(due).toContainText('Field controls')
  const empty = dialog.getByRole('button', { name: 'מחיקת כל השדות שבסל' })
  await empty.click()
  await dialog.getByRole('button', { name: 'ביטול' }).click()
  await expect(dialog).toContainText('Due')
  await empty.click()
  const confirm = dialog.getByRole('button', { name: 'אישור מחיקה' })
  await page.setViewportSize({ width: 680, height: 330 })
  await expect(confirm).toBeInViewport({ ratio: 1 })
  await confirm.click()
  await expect(due).toHaveCount(0)
  await expect(draft).toBeVisible()
  await expect(empty).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.choice select')).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.reload()
  await page.getByLabel('ביטול פעולה', { exact: true }).click()
  await open.click()
  await expect(due).toBeVisible()
  await dialog.getByRole('button', { name: 'שחזור Due', exact: true }).click()
  await expect(due).toHaveCount(0)
  await draft.getByRole('button').click()
  await expect(draft).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(date).toBeVisible()
  await expect(page.locator('table')).toContainText('Draft for trash')
})

test('Restoring a parent unlocks its field in the same Trash list', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  const { owner, write } = await table(page)
  await write('/items/' + owner, { name: 'Review group' }, 'PATCH')
  const state: Snapshot = await (await page.request.get('/api/state')).json()
  const date = state.fields.find(
    (f) => f.owner_id === owner && f.kind === 'date',
  )!
  await write(
    '/fields/' + date.id,
    { label: 'Review date', archived: true },
    'PATCH',
  )
  await write('/items/' + owner + '/trash', {})
  await page.goto('/')
  await page.getByRole('button', { name: 'Trash', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const row = dialog.getByRole('listitem').filter({ hasText: 'Review date' })
  const restore = row.getByRole('button')
  await expect(restore).toBeDisabled()
  await expect(row).toContainText('Review group')
  await dialog
    .getByRole('button', { name: 'Restore Review group', exact: true })
    .click()
  await expect(restore).toBeEnabled()
  await restore.click()
  await expect(row).toHaveCount(0)
  await page.goto('/items/' + owner)
  await expect(page.locator('th[data-kind=date]')).toContainText('Review date')
})
