import { expect, installTestKeyboardIme, test } from './browser-test'

test('a Return relayed by the IME goes to native submit without asking the IME again', async ({
  page,
}) => {
  await page.goto('/')
  const input = page.locator('#keyboard-voice-input')
  await input.fill('draft')
  await page.evaluate(() =>
    window.__xsoKeyboardIme!.armNativeKey('return', 0x0d, false),
  )
  await input.press('Enter')
  await expect
    .poll(() =>
      page.evaluate(
        () => window.messages.filter((message) => message === 'native-submit').length,
      ),
    )
    .toBe(1)
  expect(
    await page.evaluate(() =>
      window.messages.some((message) => message.startsWith('return-request ')),
    ),
  ).toBe(false)
})

test.beforeEach(async ({ page }) => {
  await page.setContent('<input id="keyboard-voice-input">')
  await page.evaluate(() => {
    window.messages = []
  })
  await installTestKeyboardIme(page)
})

test('native edit ack follows default action, including a no-op edge', async ({
  page,
}) => {
  await page.locator('input').fill('ab')
  await page.evaluate(() =>
    window.__xsoKeyboardIme!.armNativeKey('1', 0x08, false),
  )
  await page.keyboard.down('Backspace')
  await expect
    .poll(() => page.evaluate(() => window.messages))
    .toContain('xso-keyboard-ime native 1 ok')
  await expect(page.locator('input')).toHaveValue('a')
  await page.evaluate(() =>
    window.__xsoKeyboardIme!.armNativeKey('2', 0x08, true),
  )
  await page.keyboard.up('Backspace')
  await expect
    .poll(() => page.evaluate(() => window.messages))
    .toContain('xso-keyboard-ime native 2 ok')
  await page.locator('input').fill('')
  await page.evaluate(() =>
    window.__xsoKeyboardIme!.armNativeKey('3', 0x25, false),
  )
  await page.keyboard.down('ArrowLeft')
  await expect
    .poll(() => page.evaluate(() => window.messages))
    .toContain('xso-keyboard-ime native 3 ok')
  await page.keyboard.up('ArrowLeft')
})

test('an early submission waits for Backspace and acknowledges its default action once', async ({
  page,
}) => {
  const input = page.locator('input')
  await input.fill('ab')
  await page.evaluate(() => {
    const api = window.__xsoKeyboardIme!
    api.armNativeKey('1', 0x08, false)
    api.nativeKeySubmitted('1')
  })
  const receipts = () => page.evaluate(() =>
    window.messages.filter((value) => value.startsWith('xso-keyboard-ime native 1 ')),
  )
  await page.waitForTimeout(25)
  expect(await receipts()).toEqual([])
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('a')
  await expect.poll(receipts).toEqual(['xso-keyboard-ime native 1 ok'])
})

test('a submission without a trusted native event times out once and releases pending state', async ({
  page,
}) => {
  await page.evaluate(() => {
    const api = window.__xsoKeyboardIme!
    api.armNativeKey('1', 0x08, false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }))
    api.nativeKeySubmitted('1')
    api.nativeKeySubmitted('1')
  })
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.messages.filter((value) => value.includes('native 1')),
      ),
    )
    .toEqual(['xso-keyboard-ime native 1 failed'])
  expect(await page.evaluate(() => window.messages)).toContain(
    'xso-keyboard-ime native-result 1 timeout-no-event',
  )
  expect(
    await page.evaluate(() =>
      window.__xsoKeyboardIme!.armNativeKey('2', 0x25, false),
    ),
  ).toBe('armed')
  await page.evaluate(() => window.__xsoKeyboardIme!.cancelNativeKey())
  await expect
    .poll(() => page.evaluate(() => window.messages))
    .toContain('xso-keyboard-ime native 2 failed')
})

test('shifted punctuation and native select-all, deletion and undo keep their defaults', async ({
  page,
}) => {
  let sequence = 10
  const edge = async (key: number, browserKey: string, up = false): Promise<void> => {
    const token = String(++sequence)
    await page.evaluate(
      ({ token, key, up }) => window.__xsoKeyboardIme!.armNativeKey(token, key, up),
      { token, key, up },
    )
    if (up) await page.keyboard.up(browserKey)
    else await page.keyboard.down(browserKey)
    await expect
      .poll(() => page.evaluate(() => window.messages))
      .toContain(`xso-keyboard-ime native ${token} ok`)
  }
  await page.locator('input').focus()
  await edge(0x10, 'Shift')
  await edge(0x31, '!')
  await edge(0x31, '!', true)
  await edge(0x10, 'Shift', true)
  await expect(page.locator('input')).toHaveValue('!')
  await page.locator('input').fill('native document')
  await edge(0x11, 'Control')
  await edge(0x41, 'a')
  await edge(0x41, 'a', true)
  await edge(0x11, 'Control', true)
  expect(
    await page
      .locator('input')
      .evaluate((element: HTMLInputElement) => [
        element.selectionStart,
        element.selectionEnd,
      ]),
  ).toEqual([0, 15])
  await edge(0x08, 'Backspace')
  await edge(0x08, 'Backspace', true)
  await expect(page.locator('input')).toHaveValue('')
  await edge(0x11, 'Control')
  await edge(0x5a, 'z')
  await edge(0x5a, 'z', true)
  await edge(0x11, 'Control', true)
  await expect(page.locator('input')).toHaveValue('native document')
})

test('a layout-specific Shift+2 result acknowledges the Windows virtual key', async ({ page }) => {
  await page.locator('input').focus()
  await page.evaluate(() => window.__xsoKeyboardIme!.armNativeKey('layout', 0x32, false))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown', modifiers: 8, code: 'Digit2', key: '"', text: '"', windowsVirtualKeyCode: 0x32,
  })
  await expect.poll(() => page.evaluate(() => window.messages)).toContain('xso-keyboard-ime native layout ok')
  await expect(page.locator('input')).toHaveValue('"')
})

test('view blur cancels an armed native edge and does not poison the next operation', async ({
  page,
}) => {
  await page.evaluate(() => {
    window.__xsoKeyboardIme!.armNativeKey('old', 0x08, false)
    window.dispatchEvent(new Event('blur'))
  })
  await expect
    .poll(() => page.evaluate(() => window.messages))
    .toContain('xso-keyboard-ime native old failed')
  expect(
    await page.evaluate(() =>
      window.__xsoKeyboardIme!.armNativeKey('new', 0x25, false),
    ),
  ).toBe('armed')
  await page.evaluate(() => window.__xsoKeyboardIme!.cancelNativeKey())
})
