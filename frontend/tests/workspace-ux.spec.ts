import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function makePath(page: Page, names: string[]) {
  let { revision } = await (await page.request.get('/api/state')).json()
  let parent_id: string | null = null
  for (const name of names) {
    const id = randomUUID()
    const res = await page.request.post('/api/items', {
      headers: { 'If-Match': String(revision) },
      data: { id, parent_id, name },
    })
    expect(res.ok()).toBeTruthy()
    revision = (await res.json()).revision
    parent_id = id
  }
  return { id: parent_id!, revision }
}

test('Deep navigation keeps history on one row and every ancestor reachable', async ({
  page,
}) => {
  const { id } = await makePath(page, [
    'Studio',
    'מסמכים'.repeat(35),
    'Drafts',
    'Chapter 5',
  ])
  await page.goto('/items/' + id)
  await expect(page.locator('h1')).toHaveText('Chapter 5')
  for (const width of [320, 390, 768, 900, 1280]) {
    await page.setViewportSize({ width, height: 640 })
    await expect
      .poll(() =>
        page.locator('nav').evaluate((el) => el.getBoundingClientRect().height),
      )
      .toBeLessThan(80)
    await expect(page.locator('.history-actions')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('nav').getByText('Drafts')).toBeInViewport()
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await page.getByRole('button', { name: 'הצגת נתיב מלא' }).click()
  await page.getByRole('dialog').getByText('Studio', { exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Studio')
})

test('A short landscape screen still has a usable tree and Escape closes one layer', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await makePath(page, ['Landscape sample'])
  await page.setViewportSize({ width: 720, height: 320 })
  await page.goto('/')
  const show = page.getByLabel('Show sidebar')
  await show.click()
  const row = page.locator('aside .tree-name').first()
  await row.scrollIntoViewIfNeeded()
  await expect(row).toBeInViewport({ ratio: 0.9 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: 'Settings', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(show).toBeFocused()
})

test('Smart filters stay in bounds when selecting long paths in either language', async ({
  page,
}) => {
  const { id } = await makePath(page, ['Reports', 'דוחשבועי'.repeat(36)])
  await page.goto('/smart/week')
  for (const lang of ['he', 'en']) {
    await page.evaluate((lang) => localStorage.setItem('nest-lang', lang), lang)
    await page.reload()
    const scope = page.locator('.rules select').first()
    await page.locator('summary').waitFor()
    if (!(await scope.isVisible())) await page.locator('summary').click()
    await scope.selectOption(id)
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 700 })
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width)
      expect(await scope.evaluate((el) => el.clientHeight)).toBeLessThan(56)
      expect(
        await page.locator('summary').evaluate((el) => el.clientHeight),
      ).toBeLessThan(90)
    }
  }
})

test('Trash restore and settings labels fit on small phones', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  const { id, revision } = await makePath(page, ['Recycle'.repeat(38)])
  const res = await page.request.post('/api/items/' + id + '/trash', {
    headers: { 'If-Match': String(revision) },
    data: {},
  })
  expect(res.ok()).toBeTruthy()
  await page.setViewportSize({ width: 320, height: 630 })
  await page.goto('/')
  await page.getByLabel('Show sidebar').click()
  await page.getByRole('button', { name: 'Trash', exact: true }).click()
  const restore = page
    .locator('.trashrow')
    .filter({ hasText: 'Recycle' })
    .getByRole('button')
  expect(await restore.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )
  await restore.click()
  await expect(restore).toHaveCount(0)
  if (await page.locator('dialog').count()) await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const system = page.getByRole('button', { name: 'System', exact: true })
  expect(await system.evaluate((el) => el.clientHeight)).toBeLessThan(55)
  await system.click()
  await expect(system).toHaveAttribute('aria-pressed', 'true')
})

test('A new search keeps the input still and only announces an empty result after the response', async ({
  page,
}) => {
  await makePath(page, ['Findings', 'Findings sample'])
  await page.goto('/')
  await page.locator('.quick').click()
  await expect(page.locator('.matches .result').first()).toBeVisible()
  const input = page.locator('.modal input')
  const origin = await input.boundingBox()
  const query = 'no-such-item-' + randomUUID()
  const response = page.waitForResponse((res) =>
    res.url().includes('/api/search?q=' + query),
  )
  await input.fill(query)
  await response
  await expect(page.locator('.matches')).toContainText('אין תוצאות')
  expect(await input.boundingBox()).toEqual(origin)
  await input.fill('Findings')
  await expect(page.locator('.result')).toHaveCount(2)
  await input.press('ArrowUp')
  await input.press('Enter')
  await expect(page.locator('h1')).toHaveText('Findings sample')
})

test('View follows navigation and reload without creating fields on entry', async ({
  page,
}) => {
  const { id } = await makePath(page, ['Degree', 'Term', 'Databases'])
  await page.goto('/items/' + id)
  const active = page.locator('main [data-view][aria-pressed=true]')
  const view = (kind: string) => page.locator('main [data-view=' + kind + ']')
  await view('gallery').click()
  await expect(active).toHaveAttribute('data-view', 'gallery')
  await page.locator('nav').getByText('Term').click()
  await expect(page.locator('.gallery-card')).toContainText('Databases')
  await page.locator('.gallery-card').click()
  await expect(page.locator('h1')).toHaveText('Databases')
  const savedView = page.waitForResponse('**/api/views/' + id)
  await view('board').click()
  await expect(page.locator('.board-lane')).toHaveCount(1)
  // The new layout renders before the server records the view preference.
  const saved = await savedView
  expect(saved.ok()).toBeTruthy()
  const { revision, fields } = await saved.json()
  expect(fields).not.toContainEqual(expect.objectContaining({ owner_id: id }))
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Term')
  await expect(active).toHaveAttribute('data-view', 'board')
  await expect(page.locator('[data-lane=unassigned]')).toContainText(
    'Databases',
  )
  await page.reload()
  await expect(active).toHaveAttribute('data-view', 'board')
  await expect(page.locator('.board-heading')).toContainText('כל הפריטים')
  expect(await (await page.request.get('/api/revision')).json()).toEqual({
    revision,
  })
  await page.locator('.board-add').click()
  await page.locator('#composer').fill('Networking')
  await page.locator('#composer').press('Enter')
  await expect(page.locator('.board-card')).toHaveCount(2)
  await page.locator('.board-move').last().click()
  await page.getByRole('button', { name: 'למעלה', exact: true }).click()
  await expect(page.locator('.board-name')).toHaveText([
    'Networking',
    'Databases',
  ])
  await view('table').click()
  await page.locator('.item-link').filter({ hasText: 'Databases' }).click()
  await expect(page.locator('h1')).toHaveText('Databases')
  await expect(active).toHaveAttribute('data-view', 'table')
  await page.locator('nav .workspace-home').click()
  await expect(page.locator('h1')).toHaveText('המרחב שלי')
  await expect(active).toHaveAttribute('data-view', 'table')
})

test('A second tab can change its view without switching the first tab', async ({
  page,
  context,
}) => {
  const { id } = await makePath(page, ['Two windows'])
  await page.goto('/items/' + id)
  await page.locator('[data-view=gallery]').click()
  await expect(page.locator('.gallery-grid')).toBeVisible()
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.locator('.gallery-grid')).toBeVisible()
  await other.goto('/items/' + id)
  const synced = page.waitForResponse('**/api/state')
  await other.locator('[data-view=table]').click()
  await expect(other.locator('table')).toBeVisible()
  await expect(other.locator('main')).toHaveAttribute('aria-busy', 'false')
  await page.bringToFront()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await synced
  await expect(page.locator('.gallery-grid')).toBeVisible()
  await page.reload()
  await expect(page.locator('.gallery-grid')).toBeVisible()
  await expect(other.locator('table')).toBeVisible()
})

test('Returning to List during a slow view change honors the last click', async ({
  page,
}) => {
  const { id } = await makePath(page, ['Quick navigation'])
  await page.goto('/items/' + id)
  await expect(page.locator('h1')).toHaveText('Quick navigation')
  const gallery = page.locator('main [data-view=gallery]')
  const list = page.locator('main [data-view=list]')
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  const write = page.waitForRequest('**/api/views/' + id)
  await page.route(
    '**/api/views/' + id,
    async (route) => {
      await paused
      await route.continue()
    },
    { times: 1 },
  )
  const response = page.waitForResponse('**/api/views/' + id)
  await gallery.click()
  await write
  try {
    await list.click()
  } finally {
    release()
  }
  await response
  await expect(page.getByLabel('ביטול פעולה', { exact: true })).toBeEnabled()
  await expect(list).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(list).toHaveAttribute('aria-pressed', 'true')
})

test('The active sidebar item is visible when navigating directly to a deep link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1010, height: 540 })
  const { id } = await makePath(page, [
    'Overview',
    'Chapter',
    'Assignments',
    'Exercises',
    'Solutions',
    'Appendix',
    'Footnotes',
  ])
  await page.goto('/items/' + id)
  await expect(page.locator('h1')).toHaveText('Footnotes')
  await expect(page.locator('.navtree .selected .tree-name')).toBeInViewport({
    ratio: 0.9,
  })
})

test('The matched item stays visible under a long ancestor in phone search', async ({
  page,
}) => {
  await makePath(page, ['פרויקט'.repeat(60), 'Workshop notes'])
  await page.setViewportSize({ width: 320, height: 560 })
  await page.goto('/')
  await page.locator('h1').waitFor()
  await page.keyboard.press('Control+k')
  const input = page.locator('.modal input')
  await input.fill('Workshop notes')
  const result = page.locator('.matches .result')
  await expect(result).toHaveCount(1)
  await expect(result).toBeInViewport({ ratio: 1 })
  await input.press('Enter')
  await expect(page.locator('h1')).toHaveText('Workshop notes')
})

test('A slow first load shows progress and a failed one offers a working retry', async ({
  page,
}) => {
  let fail!: () => void
  const pending = new Promise<void>((resolve) => {
    fail = resolve
  })
  await page.route(
    '**/api/state',
    async (route) => {
      await pending
      await route.abort()
    },
    { times: 1 },
  )
  await page.goto('/')
  try {
    await expect(page.getByRole('status')).toBeVisible()
    await expect(page.getByRole('button')).toHaveCount(0)
  } finally {
    fail()
  }
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'רענון' }).click()
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
