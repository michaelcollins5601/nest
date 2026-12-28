import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
test('Live week, saved filters, source edits and clearing a deadline', async ({
  page,
}) => {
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
  }
  const work = randomUUID(),
    task = randomUUID()
  await write('/items', { name: 'Smart Work', id: work })
  await write('/items', { name: 'Release', parent_id: work, id: task })
  await write('/fields', {
    kind: 'date',
    owner_id: work,
    label: 'Date',
    role: 'due',
  })
  const due = state.fields.at(-1).id
  const now = new Date()
  await write(
    '/items/' + task + '/values/' + due,
    {
      value: [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('-'),
    },
    'PUT',
  )
  await page.goto('/')
  await page.locator('.smart-link').click()
  const rows = page.locator('.smart-row')
  await expect(rows).toContainText('Release')
  await page.getByRole('button', { name: 'This week', exact: true }).click()
  await expect(page.locator('.source')).toHaveText('Smart Work')
  await page.locator('.rules summary').click()
  const mapped = page.getByRole('checkbox', { name: 'Smart Work · Date' })
  await mapped.uncheck()
  await expect(rows).toHaveCount(0)
  await page.getByText('Automatic due dates', { exact: true }).click()
  await expect(mapped).toBeChecked()
  await expect(rows).toContainText('Release')
  await page.getByLabel('Week starts').selectOption('1')
  await page.getByLabel('View name').fill('Weekly review')
  await page.getByText('Save view', { exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Weekly review')
  await page.reload()
  await rows.getByText('Release').click()
  await expect(page.locator('h1')).toHaveText('Release')
  await page.goBack()
  await rows.click({ button: 'right', position: { x: 5, y: 5 } })
  await page.locator('dialog .date-trigger').click()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('No matching items')).toBeVisible()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(rows).toContainText('Release')
  await page.locator('.rules summary').click()
  await expect(page.getByLabel('Week starts')).toHaveValue('1')
  await page.getByLabel('Group by source').uncheck()
  await expect(rows).toContainText('Smart Work')
  await page.getByLabel('View name').fill('Revised')
  await page.getByText('Update view', { exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Revised')
  await page.locator('.rules summary').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Delete view').click()
  await expect(page.locator('h1')).toHaveText('This week')
  await expect(rows).toContainText('Release')
})
