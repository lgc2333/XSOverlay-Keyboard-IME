import { expect, test } from './browser-test'
import { nativeSubmits } from './return-key'
import type { KeyboardPage } from './overlay-page'

async function arm(keyboard: KeyboardPage, id: string, key: number, up = false): Promise<void> {
  keyboard.operation('armNativeKey', { id, key, up })
  await expect.poll(() => keyboard.messages('nativeArmed').at(-1)).toEqual({ id, ok: true })
}

function results(keyboard: KeyboardPage, id: string) {
  return keyboard.messages('nativeDone').filter((entry) => entry.id === id).map((entry) => entry.result)
}

test('a Return relayed by the IME goes to native submit without asking the IME again', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const input = page.locator('#keyboard-voice-input')
  await input.fill('draft')
  await arm(keyboard, 'return', 0x0d)
  await input.press('Enter')

  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  expect(keyboard.focusMessages('return')).toHaveLength(0)
  expect(await nativeSubmits(page)).toBe(0)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
})

test('native edit ack follows default action, including a no-op edge', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  await input.fill('ab')
  await arm(keyboard, '1', 0x08)
  await page.keyboard.down('Backspace')
  await expect.poll(() => results(keyboard, '1')).toEqual(['observed'])
  await expect(input).toHaveValue('a')

  await arm(keyboard, '2', 0x08, true)
  await page.keyboard.up('Backspace')
  await expect.poll(() => results(keyboard, '2')).toEqual(['observed'])

  await input.fill('')
  await arm(keyboard, '3', 0x25)
  await page.keyboard.down('ArrowLeft')
  await expect.poll(() => results(keyboard, '3')).toEqual(['observed'])
  await page.keyboard.up('ArrowLeft')
})

test('an early submission waits for Backspace and acknowledges its default action once', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  await input.fill('ab')
  await arm(keyboard, '1', 0x08)
  keyboard.operation('nativeKeySubmitted', '1')
  await keyboard.flush()
  expect(results(keyboard, '1')).toEqual([])
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('a')
  await expect.poll(() => results(keyboard, '1')).toEqual(['observed'])
})

test('a submission without a trusted native event times out once and releases pending state', async ({ page, keyboard }) => {
  await arm(keyboard, '1', 0x08)
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' })))
  keyboard.operation('nativeKeySubmitted', '1')
  keyboard.operation('nativeKeySubmitted', '1')
  await expect.poll(() => results(keyboard, '1')).toEqual(['timeout-no-event'])

  await arm(keyboard, '2', 0x25)
  keyboard.operation('cancelNativeKey', null)
  await expect.poll(() => results(keyboard, '2')).toEqual(['host-cancelled'])
})

test('shifted punctuation and native select-all, deletion and undo keep their defaults', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  let sequence = 10
  const edge = async (key: number, browserKey: string, up = false): Promise<void> => {
    const id = String(++sequence)
    await arm(keyboard, id, key, up)
    if (up) await page.keyboard.up(browserKey)
    else await page.keyboard.down(browserKey)
    await expect.poll(() => results(keyboard, id)).toEqual(['observed'])
  }
  await input.focus()
  await edge(0x10, 'Shift')
  await edge(0x31, '!')
  await edge(0x31, '!', true)
  await edge(0x10, 'Shift', true)
  await expect(input).toHaveValue('!')
  await input.fill('native document')
  await edge(0x11, 'Control')
  await edge(0x41, 'a')
  await edge(0x41, 'a', true)
  await edge(0x11, 'Control', true)
  expect(await input.evaluate((element: HTMLInputElement) => [element.selectionStart, element.selectionEnd])).toEqual([0, 15])
  await edge(0x08, 'Backspace')
  await edge(0x08, 'Backspace', true)
  await expect(input).toHaveValue('')
  await edge(0x11, 'Control')
  await edge(0x5a, 'z')
  await edge(0x5a, 'z', true)
  await edge(0x11, 'Control', true)
  await expect(input).toHaveValue('native document')
})

test('a layout-specific Shift+2 result acknowledges the Windows virtual key', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  await input.focus()
  await arm(keyboard, 'layout', 0x32)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown', modifiers: 8, code: 'Digit2', key: '"', text: '"', windowsVirtualKeyCode: 0x32,
  })
  await expect.poll(() => results(keyboard, 'layout')).toEqual(['observed'])
  await expect(input).toHaveValue('"')
})

test('view blur cancels an armed native edge and leaves room for the next operation', async ({ page, keyboard }) => {
  await arm(keyboard, 'old', 0x08)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(() => results(keyboard, 'old')).toEqual(['window-blur'])
  await arm(keyboard, 'new', 0x25)
})
