import { test, expect } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

// Use the SDK client fixture in a separate process against Playwright's test service.
async function chat(port: string, tool: string, args: object) {
  const { stdout } = await promisify(execFile)(
    'python',
    ['-m', 'tests.mcp_client', port, tool, JSON.stringify(args)],
    { cwd: resolve('..'), timeout: 12000 },
  )
  return JSON.parse(stdout)
}

test('Chat and browser share the same item, revision and draft-safe refresh', async ({
  page,
  baseURL,
}) => {
  const port = new URL(baseURL!).port
  const parent = randomUUID()
  const api = page.request
  const state = async () => (await api.get('/api/state')).json()
  const before = await state()
  const seed = await api.post('/api/items', {
    headers: { 'If-Match': String(before.revision) },
    data: { name: 'Chat course', id: parent },
  })
  expect(seed.ok()).toBeTruthy()
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/items/' + parent)
  await expect(page.locator('h1')).toHaveText('Chat course')
  const input = page.locator('#composer')
  await input.fill('My draft')
  const created = await chat(port, 'create_item', {
    name: 'מטלה מהצ׳אט',
    parent_id: parent,
    revision: (await seed.json()).revision,
  })
  const row = page.locator('main .tree-name[data-id="' + created.id + '"]')
  await expect(row).toContainText('מטלה מהצ׳אט', { timeout: 6500 })
  await expect(input).toHaveValue('My draft')
  await row.click({ button: 'right' })
  await page.getByLabel('Name', { exact: true }).fill('Edited in browser')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(row).toContainText('Edited in browser')
  const detail = await chat(port, 'get_item', { item_id: created.id })
  expect(detail.item).toMatchObject({
    id: created.id,
    name: 'Edited in browser',
    parent_id: parent,
  })
  expect(detail.revision).toBe(created.revision + 1)
  const moved = await chat(port, 'move_item', {
    item_id: created.id,
    parent_id: null,
    revision: detail.revision,
  })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(row).toHaveCount(0)
  await expect(input).toHaveValue('My draft')
  let prompted = false
  page.once('dialog', async (dialog) => {
    prompted = true
    await dialog.dismiss()
  })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  expect(prompted).toBe(true)
  expect((await state()).revision).toBe(moved.revision)
})

test('Remote edits cannot overwrite a pending editor or be undone by a stale client', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  const api = page.request
  const id = randomUUID()
  const { revision } = await (await api.get('/api/state')).json()
  const created = await api.post('/api/items', {
    headers: { 'If-Match': String(revision) },
    data: { name: 'Before', id },
  })
  expect(created.ok()).toBeTruthy()
  await page.goto('/items/' + id)
  await page.locator('h1 button').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('My change')
  const changed = await api.patch('/api/items/' + id, {
    headers: { 'If-Match': String(revision + 1) },
    data: { name: 'Changed elsewhere' },
  })
  expect(changed.ok()).toBeTruthy()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(input).toHaveValue('My change')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Workspace changed elsewhere',
  )
  await expect(input).toHaveValue('My change')
  await page.keyboard.press('Escape')
  await expect(page.locator('h1')).toHaveText('Changed elsewhere')
  const confirmation = page.waitForEvent('dialog')
  const undo = page.getByRole('button', { name: 'Undo', exact: true }).click()
  await (await confirmation).dismiss()
  await undo
  const item = await (await api.get('/api/items/' + id)).json()
  expect(item.item.name).toBe('Changed elsewhere')
})
