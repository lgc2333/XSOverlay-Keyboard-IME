import { expect, test } from './browser-test'
import { openKeyboardPage } from './overlay-page'
import type { KeyboardPage } from './overlay-page'

let host: KeyboardPage

test.beforeEach(async ({ page }) => {
  host = await openKeyboardPage(page, '<input id="before"><input id="keyboard-voice-input"><button id="after">After</button><div id="keyboard-background"></div>')
  await host.openComposer()
})

test('script focus does not grant; clicking an already focused composer requests once', async ({ page }) => {
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('abcdef')
  await composer.focus()
  await host.flush()
  expect(host.focusMessages('request')).toHaveLength(0)
  await composer.click({ position: { x: 20, y: 10 } })
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)

  await composer.evaluate((input) => {
    input.addEventListener('blur', () => { input.setAttribute('data-blurred', 'true') })
  })
  host.focus('held', 1, { request: 1 })
  host.focus('clear', 1)
  host.focus('open', 1)
  await host.flush()
  await expect(composer).not.toHaveAttribute('data-blurred', 'true')
  await expect(composer).toBeFocused()
  await composer.click()
  await host.flush()
  expect(host.focusMessages('request')).toHaveLength(1)
  expect(host.focusMessages('cleared')).toHaveLength(1)
})

test('revocation blurs and acknowledges the composer and accepts one fresh action after reopening', async ({ page }) => {
  const composer = page.locator('#keyboard-voice-input')
  await composer.click()
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)
  host.focus('clear', 2)
  await expect.poll(() => host.focusMessages('cleared').at(-1)?.revision).toBe(2)
  await expect(composer).not.toBeFocused()
  await composer.click()
  await host.flush()
  expect(host.focusMessages('request')).toHaveLength(1)

  host.focus('open', 2)
  await host.flush()
  await composer.click()
  await expect.poll(() => host.focusMessages('request').map((item) => item.revision)).toEqual([1, 2])
})

test('focusout reports the event time and only the category of the next focus target', async ({ page }) => {
  await page.locator('#keyboard-voice-input').click()
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)
  host.focus('held', 1, { request: 1 })
  await page.locator('#after').focus()
  await expect.poll(() => host.focusMessages('cancel-focus')).toMatchObject([{
    cancelReason: 'focusout',
    nextFocus: 'other-element',
    pageEventUnixMs: expect.any(Number),
    revision: 1,
    request: 1,
  }])
})

test('a matching key on another input cannot acknowledge a pending composer edit', async ({ page }) => {
  const other = page.locator('#before')
  await other.evaluate((input: HTMLInputElement) => { input.value = 'ab' })
  await page.locator('#keyboard-voice-input').click()
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)
  host.focus('held', 1, { request: 1 })
  host.operation('armNativeKey', { id: 'old', key: 0x08, up: false })
  await expect.poll(() => host.messages('nativeArmed')).toEqual([{ id: 'old', ok: true }])
  await other.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await expect.poll(() => host.messages('nativeDone')).toEqual([{ id: 'old', result: 'focusout' }])
  await expect(other).toHaveValue('a')
})

test('Tab up uses the actual navigation target; a cross-revision pair never grants', async ({ page }) => {
  const composer = page.locator('#keyboard-voice-input')
  await page.locator('#before').focus()
  await page.keyboard.press('Tab')
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)
  host.focus('clear', 2)
  await expect.poll(() => host.focusMessages('cleared').at(-1)?.revision).toBe(2)

  await page.locator('#before').focus()
  await page.keyboard.down('Tab')
  host.focus('open', 2)
  await host.flush()
  await page.keyboard.up('Tab')
  await host.flush()
  await expect(composer).toBeFocused()
  expect(host.focusMessages('request')).toHaveLength(1)
})

test('late binding and old document messages cannot reset a new binding', async ({ page }) => {
  await host.bind('document-b', 2)
  host.focus('clear', 1, { document: 'document-b' })
  await expect.poll(() => host.focusMessages('cleared').at(-1)?.document).toBe('document-b')
  host.focus('open', 1, { document: 'document-b' })
  host.operation('bind', { document: 'document-a', generation: 1 })
  host.focus('clear', 9)
  await page.locator('#keyboard-voice-input').click()
  await expect.poll(() => host.focusMessages('request').map((item) => item.document)).toEqual(['document-b'])
  expect(host.messages('bound')).toEqual(['document-a', 'document-b'])
})

test('revocation retires pending Return before reopening the same composer', async ({ page }) => {
  const composer = page.locator('#keyboard-voice-input')
  await composer.click()
  await expect.poll(() => host.focusMessages('request')).toHaveLength(1)
  host.focus('held', 1, { request: 1 })
  await page.keyboard.press('Enter')
  await expect.poll(() => host.focusMessages('return')).toHaveLength(1)
  const id = host.focusMessages('return')[0]!.index

  host.focus('clear', 2)
  await expect.poll(() => host.focusMessages('cleared').at(-1)?.revision).toBe(2)
  host.focus('open', 2)
  await composer.click()
  await expect.poll(() => host.focusMessages('request')).toHaveLength(2)
  host.focus('held', 2, { request: 2 })
  host.operation('return', { id, taken: false })
  await page.keyboard.press('Enter')
  await expect.poll(() => host.focusMessages('return')).toHaveLength(2)
  expect(host.focusMessages('submit')).toHaveLength(0)
})
