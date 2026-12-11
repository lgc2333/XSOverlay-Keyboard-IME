import { expect, test } from './browser-test'

test('manual browsing survives repeated composition and IME-name refreshes, but selection changes reveal the candidate', async ({
  page, keyboard,
}) => {
  // ADR 0057 drops result UI while no current composer is focused.
  await page.locator('#keyboard-voice-input').focus()
  const view = {
    preedit: '',
    composing: false,
    candidates: Array.from({ length: 20 }, (_, index) => `候选词语${index + 1}`),
    selected: 0,
    selectionStart: 0,
    selectionEnd: 0,
  }
  keyboard.operation('composition', view)
  const viewport = page.locator('.ime-candidates')
  await viewport.hover()
  await page.mouse.wheel(600, 0)
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(300)
  const browsed = await viewport.evaluate((element) => element.scrollLeft)
  keyboard.operation('composition', { ...view, preedit: 'preedit'.repeat(40) })
  keyboard.operation('composerState', { active: true, ime: 'Another IME', profiles: [], activeProfile: -1 })
  await expect(page.getByText('Another IME')).toBeVisible()
  expect(await viewport.evaluate((element) => element.scrollLeft)).toBe(browsed)
  keyboard.operation('composition', { ...view, selected: 19 })
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(browsed)
  const selected = await page.locator('.ime-selected').boundingBox()
  const visible = await viewport.boundingBox()
  expect(selected!.x + selected!.width).toBeLessThanOrEqual(
    visible!.x + visible!.width + 1,
  )
})
