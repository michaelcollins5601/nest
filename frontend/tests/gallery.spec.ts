import { expect, test } from '@playwright/test'

test('Gallery shares rich fields and edits with Table, and displays computed progress', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('nest-lang', 'en'))
  await page.goto('/')
  const line = page.locator('#composer')
  const main = page.locator('main')
  const view = (name: string) =>
    page.locator('[data-view="' + name + '"]').click()
  async function add(name: string) {
    await line.fill(name)
    await line.press('Enter')
    await expect(
      main.locator('.tree-name').filter({ hasText: name }),
    ).toHaveCount(1)
  }
  const modal = page.locator('dialog.modal')
  async function save() {
    await modal.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(modal).toHaveCount(0)
  }
  async function field(label: string, kind: string) {
    await main.getByRole('button', { name: 'Add column', exact: true }).click()
    await modal.getByLabel('Field name').fill(label)
    await modal.getByLabel('Field type').selectOption(kind)
    if (kind === 'multi') {
      await modal.getByLabel('Option 1').fill('Lab')
      await modal.getByText('Add option', { exact: true }).click()
      await modal.getByLabel('Option 2').fill('Home')
    }
    if (kind === 'checkbox') await modal.getByText('Use for completion').click()
    await save()
  }
  await view('list')
  await add('Gallery courses')
  await main
    .locator('.tree-name')
    .filter({ hasText: 'Gallery courses' })
    .click()
  await add('Systems 101')
  await add('Discrete math')
  await main.locator('.tree-name').filter({ hasText: 'Systems 101' }).click()
  await add('Lab 1')
  await view('table')
  const progress = main.getByRole('progressbar', { name: 'Progress' })
  await expect(progress).toHaveCount(0)
  await field('Finished', 'checkbox')
  await expect(progress).toHaveAttribute('value', '0')
  await page.getByLabel('Finished · Lab 1', { exact: true }).check()
  await expect(progress).toHaveAttribute('value', '1')
  await expect(
    page.getByLabel('Finished · Lab 1', { exact: true }),
  ).toBeEnabled()
  await main.locator('nav').getByText('Gallery courses').click()
  await view('table')
  await field('Homepage', 'url')
  await field('Topics', 'multi')
  await field('Related', 'relation')
  await view('gallery')
  const cards = page.locator('.gallery-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.first().getByRole('progressbar')).toHaveAttribute(
    'value',
    '1',
  )
  await expect(cards.last().getByRole('progressbar')).toHaveCount(0)
  await cards.first().click({ button: 'right', position: { x: 5, y: 5 } })
  await modal.getByLabel('Name', { exact: true }).fill('Networks')
  const homepage = modal.getByLabel('Homepage')
  await homepage.fill('javascript:alert(1)')
  await expect(modal.locator('input[type=url]:invalid')).toHaveCount(1)
  await homepage.fill('https://example.org/')
  await modal.getByLabel('Add to Topics').selectOption({ label: 'Lab' })
  await modal.getByLabel('Add to Topics').selectOption({ label: 'Home' })
  await modal
    .getByLabel('Add to Related')
    .selectOption({ label: 'Gallery courses / Discrete math' })
  await save()
  await expect(cards.first()).toContainText('Discrete math')
  await expect(cards.first().getByRole('link')).toHaveAttribute(
    'href',
    'https://example.org/',
  )
  await page.getByRole('button', { name: 'Show toolbar' }).click()
  await page.getByText('Visible fields', { exact: true }).click()
  await page.getByLabel('Homepage', { exact: true }).uncheck()
  await page.reload()
  await expect(cards).toHaveCount(2)
  await expect(cards.first().getByRole('link')).toHaveCount(0)
  await view('table')
  await expect(main.getByLabel('Homepage · Networks')).toHaveValue(
    'https://example.org/',
  )
  await expect(
    main.locator('tbody tr').first().locator('.many-chip'),
  ).toHaveCount(3)
  await field('Course stage', 'status')
  await expect(progress).toHaveCount(0)
  await main.getByLabel('Edit field Course stage').click()
  await modal.getByText('Use for completion').click()
  await save()
  await expect(progress).toHaveAttribute('max', '2')
  await expect(progress).toHaveAttribute('value', '0')
  const stage = main.getByLabel('Course stage · Networks')
  await stage.selectOption({ label: 'Done' })
  await expect(progress).toHaveAttribute('value', '1')
  await view('list')
  await expect(progress).toBeVisible()
  await expect(main.getByText('1 / 2', { exact: true })).toBeVisible()
  await view('table')
  await expect(stage).toBeEnabled()
  await main.getByLabel('Edit field Course stage').click()
  await modal.getByLabel('Field type').selectOption('number')
  await expect(modal.getByRole('alert')).toContainText('cannot be converted')
  await modal.getByLabel('Field type').selectOption('select')
  await save()
  await expect(progress).toHaveCount(0)
  await expect(main.locator('th[data-kind=select]')).toContainText(
    'Course stage',
  )
  await expect(stage.locator('option:checked')).toHaveText('Done')

  const back = main.getByLabel('Add to Related · Discrete math')
  await back.selectOption({ label: 'Gallery courses / Networks' })
  await expect(back).toBeEnabled()
  await view('gallery')
  await expect(cards.last().locator('.many-chip')).toContainText('Networks')
  await cards.last().click({ button: 'right', position: { x: 5, y: 5 } })
  await modal.getByRole('button', { name: 'Move to trash' }).click()
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('Discrete math · Inactive')
  await main.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).not.toContainText('Inactive')
})
