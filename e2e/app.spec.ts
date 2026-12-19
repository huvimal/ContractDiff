import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !/^(blob|data):/.test(r.url())) throw new Error(`Unexpected request to ${r.url()}`) })
})

test('opens with the sample compared', async ({ page }) => {
  await page.goto('/?lang=vi')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 trong 12 mục cần xem lại')
  await expect(page.locator('aside')).toContainText('Tỷ lệ: 0,05%/ngày thành 0,5%/ngày')
  await page.getByRole('button', { name: /Chỉ đổi hình thức/ }).click()
  await expect(page.locator('article')).toHaveCount(2)
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 of 12 items need a look')
})

for (const kind of ['docx', 'pdf'])
  test(`reads ${kind} files and finds the same changes`, async ({ page }) => {
    await page.goto('/?lang=vi')
    await page.getByTestId('file-old').setInputFiles(`tests/fixtures/before.${kind}`)
    await expect(page.getByText('Thêm bản còn lại')).toBeVisible()
    await page.getByTestId('file-new').setInputFiles(`tests/fixtures/after.${kind}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 trong 12 mục cần xem lại')
  })

test('explains a file it cannot read and keeps the rest', async ({ page }) => {
  await page.goto('/?lang=vi')
  await page.getByTestId('file-old').setInputFiles({ name: 'x.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a zip') })
  await expect(page.getByRole('alert')).toContainText('Không đọc được tệp này')
  await expect(page.locator('article')).toHaveCount(7)
})

test('pasted text is shown as text, never as HTML, and the list downloads', async ({ page }) => {
  await page.goto('/?lang=en')
  for (const [side, price] of [['old', '10'], ['new', '12']] as const) {
    await page.locator(`.slot.${side}`).getByRole('button', { name: 'Paste text' }).click()
    await page.locator(`.slot.${side} textarea`).fill(`Article 1. Price\nThe Buyer shall pay USD ${price}. <img src=x onerror=document.title='bad'>`)
    await page.locator(`.slot.${side}`).getByRole('button', { name: 'Use this text' }).click()
  }
  await expect(page.locator('aside')).toContainText('Amount: USD 10 to USD 12')
  expect(await page.title()).not.toBe('bad')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download list (CSV)' }).click()])
  expect(readFileSync(await download.path(), 'utf8')).toContain('"Article 1","Article 1","Article 1. Price","Needs a look; Amount: USD 10 to USD 12"')
})
