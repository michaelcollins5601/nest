import { expect, type Page } from '@playwright/test'

export async function openTools(page: Page) {
  const toggle = page.locator('.tools-toggle')
  if ((await toggle.getAttribute('aria-expanded')) === 'false')
    await toggle.click()
}

export async function groupBy(page: Page, field: string, he = false) {
  await openTools(page)
  await page
    .locator('.collection-tools')
    .getByRole('button', { name: he ? /^קיבוץ/ : /^Group by/ })
    .click()
  await page
    .locator('.collection-panel')
    .getByRole('button', { name: field, exact: true })
    .click()
}
export async function statusBoard(page: Page, he = false) {
  await openTools(page)
  await page
    .locator('.collection-tools')
    .getByRole('button', { name: he ? 'הוספת שדה' : 'Add field' })
    .click()
  const dialog = page.locator('dialog.modal')
  const name = he ? 'סטטוס' : 'Status'
  await dialog.getByLabel(he ? 'שם השדה' : 'Field name').fill(name)
  await dialog.getByLabel(he ? 'סוג השדה' : 'Field type').selectOption('status')
  await dialog
    .getByRole('button', { name: he ? 'שמירה' : 'Save', exact: true })
    .click()
  await expect(dialog).toHaveCount(0)
  await groupBy(page, name, he)
}
