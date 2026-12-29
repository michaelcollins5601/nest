import { statusBoard } from './collection-tools'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function setup(page: Page) {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  let state = await (await page.request.get('/api/state')).json()
  async function write(path: string, data: object, method = 'POST') {
    const res = await page.request.fetch('/api' + path, {
      method,
      data,
      headers: { 'If-Match': String(state.revision) },
    })
    expect(res.ok()).toBeTruthy()
    state = await res.json()
    return state
  }
  const parent = randomUUID(),
    id = randomUUID()
  await write('/items', { name: 'Test collection', id: parent })
  await write('/items', { name: 'Workshop', parent_id: parent, id })
  async function field(label: string, kind: string, extra = {}) {
    const snapshot = await write('/fields', {
      label,
      kind,
      owner_id: parent,
      ...extra,
    })
    return snapshot.fields.at(-1)
  }
  return { parent, id, write, field }
}

test('Edit notes in place across views, cancel, undo and search by content', async ({
  page,
}) => {
  const { parent, id, write, field } = await setup(page)
  const details = await field('Details', 'text')
  await write(
    '/items/' + id,
    { note: 'First note', values: { [details.id]: 'מסמך mixedContent' } },
    'PATCH',
  )
  await page.goto('/items/' + parent)
  const note = page.locator('main .inline-note')
  const editor = page.locator('main textarea')
  await note.click()
  await editor.fill('Discard')
  await editor.press('Escape')
  await expect(note).toHaveText('First note')
  await note.click()
  await editor.fill('New note')
  await editor.press('Shift+Enter')
  await editor.pressSequentially('line 2')
  await editor.press('Enter')
  await expect(note).toHaveText('New note line 2')
  await page.getByLabel('Undo', { exact: true }).click()
  await expect(note).toHaveText('First note')
  for (const view of ['table', 'board', 'gallery']) {
    await page.locator('[data-view=' + view + ']').click()
    await page.locator('.surface .inline-note').click()
    await editor.fill('From ' + view)
    await editor.blur()
    await expect(note).toHaveText('From ' + view)
  }
  await page.keyboard.press('Control+k')
  const search = page.locator('dialog input')
  await search.fill('mixedcontent')
  await expect(page.locator('.matches mark')).toHaveText('mixedContent')
  await expect(page.locator('.matches')).toContainText('Details')
  await search.fill('from gallery')
  await expect(page.locator('.matches mark')).toHaveText('From gallery')
  await search.press('Enter')
  await expect(page.locator('h1')).toHaveText('Workshop')
  await page.goBack()
  await expect(page.locator('.page-note.empty-note')).toHaveText(
    'Start writing…',
  )
  await page.goForward()
  await expect(page.locator('.page-note')).toHaveText('From gallery')
  await note.click()
  await editor.fill('')
  await editor.press('Enter')
  await expect(note).toHaveCount(0)
  await expect(page.locator('.page-note.empty-note')).toBeVisible()
})

test('Pins follow originals and drafts follow their own branch and board lane', async ({
  page,
}) => {
  const { parent, id } = await setup(page)
  await page.goto('/items/' + parent)
  const line = page.locator('#composer')
  await line.fill('Parent draft')
  await page.locator('main .tree-name').click()
  await expect(line).toHaveValue('')
  await page.locator('.heading .pin-toggle').click()
  await page.locator('[data-view=board]').click()
  await statusBoard(page)
  await page.getByLabel('Add to Done').click()
  await line.fill('Child draft')
  await page.goBack()
  await expect(line).toHaveValue('Parent draft')
  const pins = page.locator('.pinned')
  await pins.getByText('Workshop').click()
  await expect(line).toHaveValue('Child draft')
  await expect(page.locator('.compose .tag')).toHaveText('Done')
  await line.press('Escape')
  await page.goBack()
  await expect(page.locator('[data-view=board]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await line.press('Enter')
  await expect(page.locator('main .board-card').last()).toContainText(
    'Parent draft',
  )
  await pins.getByText('Workshop').click()
  await expect(line).toHaveCount(0)
  await page.locator('h1 button').click()
  await page.getByLabel('Name', { exact: true }).fill('Pinned workshop')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(pins).toContainText('Pinned workshop')
  await page.reload()
  await pins.getByText('Pinned workshop').click()
  await expect(page).toHaveURL('/items/' + id)
  await pins.locator('.pin-toggle').click()
  await expect(pins).toHaveCount(0)
})

test('Saved view pin, direct status, completion and rescheduling affect only mapped fields', async ({
  page,
}) => {
  const { id, field, write, parent } = await setup(page)
  const due = await field('Deadline', 'date', { role: 'due' })
  const plan = await field('Planned', 'date')
  const done = await field('Finished', 'checkbox', { role: 'completion' })
  const status = await field('Stage', 'status', {
    options: [{ label: 'Working' }, { label: 'Ready', is_done: true }],
  })
  const day = new Date()
  const today = day.toLocaleDateString('sv-SE')
  day.setDate(day.getDate() + 1)
  const tomorrow = day.toLocaleDateString('sv-SE')
  await write(
    '/items/' + id,
    { values: { [plan.id]: today, [due.id]: today } },
    'PATCH',
  )
  await page.goto('/smart/today')
  const rules = page.locator('.rules')
  if (!(await rules.getByLabel('Scope').isVisible()))
    await rules.locator('summary').click()
  await rules.getByLabel('Scope').selectOption(parent)
  await rules.getByLabel(/Planned/).check()
  const row = page.locator('.smart-row[data-item="' + id + '"]')
  const chooseDate = row.getByRole('combobox', { name: /Move to tomorrow/ })
  await expect(chooseDate.locator('option')).toHaveCount(3)
  await chooseDate.selectOption({ label: 'Planned' })
  const values = async () =>
    (await (await page.request.get('/api/items/' + id)).json()).item.values
  await expect
    .poll(values)
    .toMatchObject({ [plan.id]: tomorrow, [due.id]: today })
  await page.getByLabel('Undo', { exact: true }).click()
  await expect(chooseDate).toBeVisible()
  await rules.getByLabel(/Deadline/).uncheck()
  await rules.getByLabel('View name').fill('Plan only')
  await rules.getByText('Save view', { exact: true }).click()
  await page.locator('.heading .pin-toggle').click()
  await page.goto('/')
  await page.locator('.pinned').getByText('Plan only').click()
  await row.getByLabel(/Stage/).selectOption({ label: 'Ready' })
  await expect.poll(values).toMatchObject({ [status.id]: status.options[1].id })
  await row.getByRole('button', { name: /Mark complete/ }).click()
  await expect(row).toHaveCount(0)
  await expect.poll(values).toMatchObject({ [done.id]: true })
  await page.getByLabel('Undo', { exact: true }).click()
  await expect(row).toBeVisible()
  await page.setViewportSize({ width: 320, height: 660 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(320)
  await row.getByRole('button', { name: /Move to tomorrow/ }).click()
  await expect
    .poll(values)
    .toMatchObject({ [plan.id]: tomorrow, [due.id]: today })
  await expect(row).toHaveCount(0)
  await page.setViewportSize({ width: 1080, height: 800 })
  await rules.locator('summary').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Delete view').click()
  await expect(page.locator('.pinned')).toHaveCount(0)
  const state = await (await page.request.get('/api/state')).json()
  const cleanup = await page.request.post('/api/items/' + parent + '/trash', {
    headers: { 'If-Match': String(state.revision) },
    data: {},
  })
  expect(cleanup.ok()).toBeTruthy()
})

test('Sidebar slides out toward the correct edge, with an instant reduced motion option', async ({
  page,
}) => {
  await page.goto('/')
  const aside = page.locator('aside')
  for (const lang of ['he', 'en']) {
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    for (const width of [1100, 390]) {
      await page.setViewportSize({ width, height: 760 })
      if (width === 390) await page.locator('nav button.icon').first().click()
      await expect(aside).toBeVisible()
      const during = await aside.evaluate(async (el) => {
        ;(el.querySelector('.brand .icon') as HTMLButtonElement).click()
        await new Promise(requestAnimationFrame)
        const animation = el
          .getAnimations()
          .find(
            (a) =>
              a instanceof CSSTransition &&
              a.transitionProperty !== 'visibility',
          )
        if (!animation) return null
        animation.pause()
        animation.currentTime = 85
        const x = el.getBoundingClientRect().x
        animation.finish()
        return x
      })
      expect(during).not.toBeNull()
      if (lang === 'he') expect(during).toBeGreaterThan(width - 248)
      else expect(during).toBeLessThan(0)
      await expect(aside).toBeHidden()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)
    }
    await page.setViewportSize({ width: 1100, height: 760 })
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('aside .brand .icon').click()
  await expect(aside).toBeHidden()
  expect(await aside.evaluate((el) => el.getAnimations().length)).toBe(0)
})
