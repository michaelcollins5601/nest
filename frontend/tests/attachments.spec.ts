import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function openItem(page: Page, lang = 'en') {
  const id = randomUUID()
  const { revision } = await (await page.request.get('/api/state')).json()
  const response = await page.request.post('/api/items', {
    headers: { 'If-Match': String(revision) },
    data: { id, name: 'מערכות הפעלה' },
  })
  expect(response.ok()).toBeTruthy()
  await page.addInitScript(
    (lang) => localStorage.setItem('nest-lang', lang),
    lang,
  )
  await page.goto('/items/' + id)
  await expect(page.locator('h1')).toHaveText('מערכות הפעלה')
}

test('Start writing below the item title without attaching a file', async ({
  page,
}) => {
  await openItem(page, 'he')
  const start = page.getByRole('button', { name: 'התחילו לכתוב…' })
  const editor = page.locator('.page-files textarea')
  await expect(start).toBeVisible()
  const area = (await page.locator('.page-files').boundingBox())!
  await page.mouse.click(area.x + 8, area.y + area.height / 2)
  await expect(editor).toBeFocused()
  await editor.fill('טיוטה')
  await editor.press('Escape')
  await expect(start).toBeVisible()
  await start.click()
  await expect(editor).toHaveValue('')
  await editor.fill('טקסט ללא קבצים')
  await editor.press('Enter')
  await expect(page.locator('.page-note')).toHaveText('טקסט ללא קבצים')
  await page.reload()
  await expect(page.locator('.page-note')).toHaveText('טקסט ללא קבצים')
  await expect(page.locator('.file-slot')).toHaveCount(0)
})

test('Plain notes surround files, previews resize, move, persist and undo', async ({
  page,
}) => {
  await openItem(page)
  const pdf = await page.pdf()
  const image = await page.locator('h1').screenshot()
  const chooser = page.waitForEvent('filechooser')
  await page.getByLabel('Attach file').click()
  await (
    await chooser
  ).setFiles([
    { name: 'צילום.png', mimeType: 'image/png', buffer: image },
    { name: 'Guide.pdf', mimeType: 'application/pdf', buffer: pdf },
  ])
  const tiles = page.locator('.file-slot')
  const options = page.locator('.file-options:popover-open')
  const editor = page.locator('.page-files textarea')
  const panels = page.locator('.page-files .inline-note')
  await expect(tiles).toHaveCount(2)
  await page.getByText('Write above files…').click()
  await editor.fill('Intro')
  await editor.press('Enter')
  await expect(panels).toHaveText('Intro')
  await page.getByText('Write below file…').click()
  await editor.fill('Bottom')
  await editor.blur()
  await expect(panels).toHaveText(['Intro', 'Bottom'])
  await tiles.first().locator('.icon').click()
  await options.getByText('Write below file').click()
  await editor.fill('Between')
  await editor.press('Enter')
  await expect(panels).toHaveText(['Intro', 'Between', 'Bottom'])
  await tiles.first().locator('.file-open').click()
  await expect(page.locator('dialog img')).toBeVisible()
  await page.keyboard.press('Escape')
  await tiles.last().locator('.file-open').click()
  await expect(page.locator('dialog iframe')).toHaveAttribute(
    'src',
    /attachments\//,
  )
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await tiles.first().locator('.file-open').press('Alt+ArrowRight')
  await expect(tiles.first()).toContainText('Guide.pdf')
  await expect(panels).toHaveText(['Intro', 'Between', 'Bottom'])
  await tiles.last().locator('.icon').click()
  await options.getByText('Inline preview').click()
  await options.getByRole('slider').press('ArrowRight')
  await expect(tiles.last().locator('.file-card')).toHaveAttribute(
    'style',
    /65%/,
  )
  await options.getByLabel('Center').click()
  await expect(tiles.last()).toHaveAttribute('data-align', 'center')
  await page.reload()
  await expect(tiles.last().locator('.file-card')).toHaveAttribute(
    'style',
    /65%/,
  )
  await expect(tiles.last()).toHaveAttribute('data-align', 'center')
  await tiles.last().locator('.icon').click()
  await options.getByText('Remove file').click()
  await expect(tiles).toHaveCount(1)
  await expect(panels).toHaveText(['Intro', 'Between Bottom'])
  await page.getByLabel('Undo', { exact: true }).click()
  await expect(tiles).toHaveCount(2)
  await expect(panels).toHaveText(['Intro', 'Between', 'Bottom'])
  await tiles.first().locator('.icon').click()
  await options.getByText('Move above text').click()
  await expect(panels).toHaveText(['Intro Between', 'Bottom'])
  await page.getByLabel('Undo', { exact: true }).click()
  await expect(panels).toHaveText(['Intro', 'Between', 'Bottom'])
  await page.goto('/')
  await page.goBack()
  await expect(tiles).toHaveCount(2)
  await page.goForward()
  await expect(tiles).toHaveCount(0)
})

test('Dragging a file changes order without opening a preview or losing pending text', async ({
  page,
}) => {
  await openItem(page)
  const img = await page.locator('h1').screenshot()
  const picker = page.locator('#attach-picker')
  const files = page.locator('.file-slot')
  await picker.setInputFiles({
    name: 'first.png',
    mimeType: 'image/png',
    buffer: img,
  })
  await page.getByText('Write below file…').click()
  const editor = page.locator('.page-files textarea')
  await editor.fill('Keep me')
  await picker.setInputFiles({
    name: 'next.png',
    mimeType: 'image/png',
    buffer: img,
  })
  await expect(files).toHaveCount(2)
  await expect(editor).toHaveValue('Keep me')
  await editor.press('Escape')
  await files
    .first()
    .locator('.file-open')
    .dragTo(files.last(), { targetPosition: { x: 220, y: 28 } })
  await expect(files.first()).toContainText('next.png')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('Drop and paste files, preserve plain text and fit mobile RTL', async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 720 })
  await openItem(page, 'he')
  const tiles = page.locator('.file-slot')
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File(['hello'], 'readme.txt', { type: 'text/plain' }),
    )
    document
      .querySelector('main')!
      .dispatchEvent(
        new DragEvent('drop', { bubbles: true, dataTransfer: transfer }),
      )
  })
  await expect(tiles).toHaveCount(1)
  const download = page.waitForEvent('download')
  await tiles.first().locator('.file-open').click()
  expect((await download).suggestedFilename()).toBe('readme.txt')
  await page.locator('.empty-note').first().click()
  const editor = page.locator('.page-files textarea')
  await editor.fill('שורה ראשונה')
  await editor.evaluate((el) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['test'], 'קובץ'.repeat(30) + '.txt'))
    el.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
    )
  })
  await expect(tiles).toHaveCount(2)
  await expect(editor).toHaveValue('שורה ראשונה')
  await editor.press('Enter')
  await expect(page.locator('.page-files .inline-note')).toHaveText(
    'שורה ראשונה',
  )
  await tiles.last().locator('.icon').click()
  await expect(page.locator('.file-options:popover-open')).toBeInViewport({
    ratio: 1,
  })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(350)
})

for (const lang of ['he', 'en']) {
  test(
    'Resize a thumbnail and inline image from all corners in ' + lang,
    async ({ page }) => {
      await openItem(page, lang)
      const image = await page.locator('h1').screenshot()
      await page.locator('#attach-picker').setInputFiles(
        ['first', 'second'].map((name) => ({
          name: name + '.png',
          mimeType: 'image/png',
          buffer: image,
        })),
      )
      const slot = page.locator('.file-slot').first()
      const card = slot.locator('.file-card')
      const photo = slot.locator('.file-photo')
      await expect(slot.locator('.file-thumb')).toBeVisible()
      const writes: string[] = []
      page.on('request', (r) => {
        if (r.method() === 'PATCH' && r.url().includes('/attachments/'))
          writes.push(r.postData()!)
      })
      async function drag(corner: string, dx: number, dy: number) {
        await photo.hover()
        const point = slot.locator('[data-corner="' + corner + '"]')
        await expect(point).toHaveCSS('opacity', '1')
        const rect = (await point.boundingBox())!
        const x = rect.x + rect.width / 2,
          y = rect.y + rect.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + dx, y + dy, { steps: 8 })
      }
      await drag(lang === 'he' ? 'sw' : 'se', lang === 'he' ? -275 : 275, 50)
      await expect(slot).toHaveClass(/expanded/)
      await expect(
        page.locator('.order-preview, dialog[open], :popover-open'),
      ).toHaveCount(0)
      expect(writes).toHaveLength(0)
      await page.mouse.up()
      await expect.poll(() => writes.length).toBe(1)
      await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
      const initial = await card.getAttribute('style')
      await page.reload()
      await expect(card).toHaveAttribute('style', initial!)
      await page.locator('nav button:has(.lucide-undo-2)').click()
      await expect(slot.locator('.file-thumb')).toBeVisible()
      await page.locator('nav button:has(.lucide-redo-2)').click()
      await expect(card).toHaveAttribute('style', initial!)
      for (const [i, corner] of ['nw', 'ne', 'se', 'sw'].entries()) {
        const sign = i % 2 === 0 ? 1 : -1
        const before = (await card.boundingBox())!.width
        await drag(
          corner,
          sign * (corner.endsWith('w') ? -82 : 82),
          sign * (corner.startsWith('n') ? -15 : 15),
        )
        const after = (await card.boundingBox())!.width
        expect((after - before) * sign).toBeGreaterThan(45)
        const ratioError = await photo
          .locator('img')
          .evaluate((el: HTMLImageElement) =>
            Math.abs(
              el.height - (el.width * el.naturalHeight) / el.naturalWidth,
            ),
          )
        expect(ratioError).toBeLessThan(1)
        await page.mouse.up()
        await expect.poll(() => writes.length).toBe(i + 2)
        await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
        await expect(page.locator('.order-preview, dialog[open]')).toHaveCount(
          0,
        )
      }
      const saved = await card.getAttribute('style')
      await drag('se', 95, 45)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await expect(card).toHaveAttribute('style', saved!)
      expect(writes).toHaveLength(5)
      await expect(slot).toContainText('first.png')
      await photo.click()
      await expect(page.locator('dialog img')).toBeVisible()
    },
  )
}

for (const lang of ['he', 'en']) {
  test(
    'PDF corners and file card edges resize independently in ' + lang,
    async ({ page }) => {
      await openItem(page, lang)
      await page.locator('#attach-picker').setInputFiles([
        {
          name: 'demo.pdf',
          mimeType: 'application/pdf',
          buffer: await page.pdf(),
        },
        {
          name: 'notes.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('text'),
        },
      ])
      const tiles = page.locator('.file-slot')
      await expect(tiles).toHaveCount(2)
      const pdf = tiles.first(),
        card = tiles.last()
      const edge = lang === 'he' ? 'w' : 'e',
        sign = lang === 'he' ? -1 : 1
      const rect = async (el: import('@playwright/test').Locator) =>
        (await el.boundingBox())!
      async function drag(
        tile: typeof card,
        corner: string,
        x: number,
        y: number,
        cancel = false,
      ) {
        const handle = tile.locator('[data-corner="' + corner + '"]')
        await handle.hover()
        const box = await rect(handle)
        await page.mouse.down()
        await page.mouse.move(
          box.x + box.width / 2 + x,
          box.y + box.height / 2 + y,
          { steps: 10 },
        )
        if (cancel) await page.keyboard.press('Escape')
        await page.mouse.up()
        await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false')
        await expect(page.locator('dialog[open],.order-preview')).toHaveCount(0)
      }
      const before = await rect(card)
      await drag(card, edge, sign * 80, 0)
      expect((await rect(card)).width).toBeCloseTo(before.width + 80, 0)
      await drag(pdf, 's' + edge, sign * 150, 80)
      const frame = pdf.locator('iframe')
      await expect(frame).toBeVisible()
      const first = await rect(frame)
      await drag(pdf, 's' + edge, 0, 90)
      const taller = await rect(frame)
      expect(taller.height).toBeCloseTo(first.height + 90, 0)
      expect(taller.width).toBe(first.width)
      await drag(pdf, 'n' + edge, sign * 98, 0)
      const wider = await rect(frame)
      expect(wider.width).toBeGreaterThan(taller.width + 80)
      expect(wider.height).toBe(taller.height)
      await drag(pdf, 's' + edge, sign * 55, 50, true)
      await page.reload()
      await expect(frame).toBeVisible()
      expect((await rect(frame)).height).toBe(wider.height)
      expect((await rect(frame)).width).toBe(wider.width)
      expect((await rect(card)).width).toBeCloseTo(before.width + 80, 0)
      await page.locator('nav button:has(.lucide-undo-2)').click()
      await expect
        .poll(async () => (await rect(frame)).width)
        .toBe(taller.width)
    },
  )
}
