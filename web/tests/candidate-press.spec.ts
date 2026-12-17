import { expect, test } from './browser-test'

test('a press on a candidate asks for the digit it draws', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  keyboard.operation('composition', {
    preedit: 'ni',
    composing: true,
    candidates: Array.from({ length: 12 }, (_, index) => `candidate-${index + 1}`),
    selected: 0,
    selectionStart: 2,
    selectionEnd: 2,
  })
  keyboard.operation('composerState', {
    active: true,
    ime: 'Test IME',
    profiles: [],
    activeProfile: -1,
    candidateClick: true,
  })
  const candidates = page.locator('.ime-candidate')
  await expect(candidates).toHaveCount(12)
  await expect(candidates.nth(2)).toHaveClass(/dropdown-item/)
  await expect(candidates.nth(9)).not.toHaveClass(/dropdown-item/)
  await candidates.nth(2).click()
  const requests = keyboard.focusMessages('candidate')
  await expect.poll(() => requests.at(-1)).toMatchObject({ kind: 'candidate', index: 2 })
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})
