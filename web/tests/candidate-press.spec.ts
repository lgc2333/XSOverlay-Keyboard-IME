import { expect, test } from './browser-test'

const composition = {
  preedit: 'ni',
  composing: true,
  candidates: Array.from({ length: 12 }, (_, index) => `candidate-${index + 1}`),
  selected: 0,
  selectionStart: 2,
  selectionEnd: 2,
}

const composer = { active: true, ime: 'Test IME', profiles: [], activeProfile: -1, candidateClick: true }

test.beforeEach(async ({ keyboard }) => {
  await keyboard.holdComposer()
  keyboard.operation('composition', composition)
  keyboard.operation('composerState', composer)
})

test('only the first nine candidates show digits and send requests with the held focus ticket', async ({ page, keyboard }) => {
  const candidates = page.locator('.ime-candidate')
  await expect(candidates).toHaveCount(12)
  await expect(candidates.locator('.ime-number')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  await expect(page.locator('.ime-candidate.dropdown-item')).toHaveCount(9)
  await candidates.nth(8).click()
  await keyboard.flush()
  const { document, revision, request } = keyboard.focusMessages('request')[0]!
  expect(keyboard.focusMessages('candidate')).toEqual([
    { kind: 'candidate', index: 8, document, revision, request },
  ])
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})

test('pressing an unnumbered candidate leaves the composer alone', async ({ page, keyboard }) => {
  const tenth = page.locator('.ime-candidate').nth(9)
  await expect(tenth).not.toHaveClass(/dropdown-item/)
  await tenth.click()
  await keyboard.flush()
  expect(keyboard.focusMessages('candidate')).toHaveLength(0)
  expect(keyboard.focusMessages('cancel-focus')).toHaveLength(0)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})

test('secondary buttons do not pick a candidate', async ({ page, keyboard }) => {
  const first = page.locator('.ime-candidate').first()
  await first.click({ button: 'right' })
  await first.click({ button: 'middle' })
  await keyboard.flush()
  expect(keyboard.focusMessages('candidate')).toHaveLength(0)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})

test('a candidate cannot be picked once composition ends', async ({ page, keyboard }) => {
  keyboard.operation('composition', { ...composition, composing: false })
  await keyboard.flush()
  const first = page.locator('.ime-candidate').first()
  await expect(first).not.toHaveClass(/dropdown-item/)
  await first.click()
  await keyboard.flush()
  expect(keyboard.focusMessages('candidate')).toHaveLength(0)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})

test('a change in eligibility keeps the browse position and updates the same candidates', async ({ page, keyboard }) => {
  const viewport = page.locator('.ime-candidates')
  const first = page.locator('.ime-candidate').first()
  await expect(first).toHaveClass(/dropdown-item/)
  const offset = await viewport.evaluate(element => {
    element.scrollLeft = 450
    return element.scrollLeft
  })
  expect(offset).toBeGreaterThan(0)
  keyboard.operation('composerState', { ...composer, candidateClick: false })
  await expect(first).not.toHaveClass(/dropdown-item/)
  expect(await viewport.evaluate(element => element.scrollLeft)).toBe(offset)
  await first.click()
  await keyboard.flush()
  expect(keyboard.focusMessages('candidate')).toHaveLength(0)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
  keyboard.operation('composerState', composer)
  await expect(first).toHaveClass(/dropdown-item/)
  await first.click()
  await keyboard.flush()
  expect(keyboard.focusMessages('candidate')).toMatchObject([{ index: 0 }])
})
