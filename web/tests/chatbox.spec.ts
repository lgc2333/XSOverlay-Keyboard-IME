import { expect, test } from './browser-test'

test.beforeEach(async ({ page, keyboard }) => {
  await page.evaluate(() => {
    const toggle = document.createElement('button')
    toggle.id = 'keyboard-toolbar-button-vrc'
    toggle.setAttribute('aria-pressed', 'true')
    document.getElementById('keyboard-container')!.append(toggle)
  })
  await keyboard.holdComposer()
})

test('reports the focused VRC composer and stops on blur without clearing text', async ({
  page, keyboard,
}) => {
  await page.locator('#keyboard-voice-input').fill('hello VRChat')
  await expect
    .poll(() => keyboard.messages('chatbox').at(-1))
    .toEqual({
      revision: 0,
      active: true,
      text: 'hello VRChat',
      submitting: false,
    })
  await page.locator('#key-F1').focus()
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(false)
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('hello VRChat')
})

test('shows the length notice while preserving the full local text', async ({
  page,
}) => {
  const text = 'a'.repeat(145)
  await page.locator('#keyboard-voice-input').fill(text)
  const error = page.getByRole('status')
  await expect(error).toHaveText('VRChat chatbox text must be 144 characters or fewer.')
  await expect(error).toBeVisible()
  await expect(page.locator('#keyboard-voice-input')).toHaveValue(text)
  await page.locator('#keyboard-voice-input').fill('a'.repeat(144))
  await expect(error).toBeHidden()
})

test('excludes inline codes and retains the committed selection until IME writeback', async ({
  page, keyboard,
}) => {
  await page.locator('#keyboard-voice-input').fill('before SELECT after')
  await expect
    .poll(() => keyboard.messages('chatbox').at(-1)?.text)
    .toBe('before SELECT after')
  await page.evaluate(() => {
    const input = document.getElementById('keyboard-voice-input') as HTMLInputElement
    input.setSelectionRange(7, 13)
  })
  keyboard.operation('composition', {
    preedit: 'ni', composing: true, candidates: ['你'], selected: 0,
    selectionStart: 2, selectionEnd: 2,
  })
  await expect(page.locator('#keyboard-ime-preedit')).toHaveText('ni')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('before SELECT after')
  expect(keyboard.messages('chatbox').at(-1)?.text).toBe('before SELECT after')
  keyboard.operation('insert', { id: 1, text: '你' })
  await expect
    .poll(() => keyboard.messages('chatbox').at(-1)?.text)
    .toBe('before 你 after')
  expect(keyboard.messages('chatbox').some((state) => state.text.includes('ni'))).toBe(false)
})

test('observes speech and native clears that update the toolbar without input events', async ({
  page, keyboard,
}) => {
  await page.evaluate(() => {
    const input = document.getElementById('keyboard-voice-input') as HTMLInputElement
    input.value = 'provisional speech'
    input.setAttribute('aria-busy', 'false')
  })
  await expect
    .poll(() => keyboard.messages('chatbox').at(-1)?.text)
    .toBe('provisional speech')
  await page.evaluate(() => {
    const input = document.getElementById('keyboard-voice-input') as HTMLInputElement
    input.value = ''
    input.placeholder = 'Click to type, or speak to yap!'
  })
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.text).toBe('')
})

test('VRC toggle and native send pending state reach the host', async ({
  page, keyboard,
}) => {
  await page.locator('#keyboard-voice-input').fill('draft')
  await page.evaluate(() =>
    document.getElementById('keyboard-voice-input')!.setAttribute('aria-busy', 'true'),
  )
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.submitting).toBe(true)
  await page.evaluate(() =>
    document
      .getElementById('keyboard-toolbar-button-vrc')!
      .setAttribute('aria-pressed', 'false'),
  )
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(false)
})

test('keeps typing active through a transient input-mode focus change', async ({
  page, keyboard,
}) => {
  keyboard.operation('composerState', { active: true, ime: '中文输入法', profiles: [], activeProfile: -1 })
  keyboard.operation('switchIcon', { kind: 'glyph', glyph: '中', font: '', tooltip: '', enabled: true })
  await expect(page.locator('.ime-switch-key')).toHaveCount(1)
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(true)
  const start = keyboard.messages('chatbox')

  await page.locator('.ime-switch-key').dispatchEvent('pointerdown')
  await page.locator('#keyboard-voice-input').evaluate((input) => input.blur())
  await page.locator('#keyboard-voice-input').focus()
  keyboard.operation('composerState', { active: true, ime: '切换后输入法', profiles: [], activeProfile: -1 })
  await expect(page.getByText('切换后输入法')).toBeVisible()
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(true)

  const during = keyboard.messages('chatbox')
  expect(during.slice(start.length).some((state) => !state.active)).toBe(false)
})
