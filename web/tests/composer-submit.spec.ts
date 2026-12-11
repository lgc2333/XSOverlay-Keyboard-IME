import { expect, test } from './browser-test'
import { nativeSubmits, observeReturnSound, pressReturn, returnSounds } from './return-key'

test('replays the native send after the host restores the old focus target', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toMatchObject([
    { document: 'document-a', revision: 1, request: 1 },
  ])
  expect(await nativeSubmits(page)).toBe(0)

  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
  await expect(composer).toBeFocused()
  await page.evaluate(async () => {
    // Model the installed API's blur when it receives the native release notification.
    const { Client } = await import('/apps/Shared/js/api.js')
    Client.Socket!.addEventListener('message', (event) => {
      if (JSON.parse(event.data).command === 'KeyboardInputFocusReleased')
        document.getElementById('keyboard-voice-input')!.blur()
    })
  })
  keyboard.send('KeyboardInputFocusReleased', { focusId: 'native-focus', reason: 'manual' })
  await keyboard.flush()
  await expect(composer).toBeFocused()
  keyboard.send('KeyboardTextSent', null)
  await expect(composer).not.toBeFocused()
})

test('shows an error and preserves the draft when the old focus cannot be restored', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)

  keyboard.focus('submit-cleared', 2, { restored: false })
  await expect(page.getByRole('status')).toHaveText('Send failed. Try again.')
  await expect(page.getByRole('status')).toBeVisible()
  await expect(page.locator('#keyboard-voice-input + [role="status"]')).toBeVisible()
  await expect(composer).toBeFocused()
  await expect(composer).toHaveValue('draft')
  expect(await nativeSubmits(page)).toBe(0)
})

test('a native success receipt removes an earlier error and ends editing', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: false })
  await expect(page.getByRole('status')).toHaveText('Send failed. Try again.')

  keyboard.focus('open', 2)
  await keyboard.flush()
  await page.locator('#keyboard-voice-send').click()
  await pressReturn(page, 'pointer')
  await composer.press('Enter')
  await keyboard.flush()
  expect(await nativeSubmits(page)).toBe(0)
  await composer.click()
  await expect.poll(() => keyboard.focusMessages('request')).toHaveLength(2)
  keyboard.focus('held', 2, { request: 2 })
  await keyboard.flush()
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(2)
  keyboard.focus('submit-cleared', 3, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
  await expect(composer).toBeFocused()
  await expect(page.getByRole('status')).toBeVisible()
  keyboard.send('KeyboardTextSent', null)
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(composer).not.toBeFocused()
})

test('genuine focus loss cancels a deferred send before restoration arrives', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  await page.locator('#keyboard-voice-input').fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  await page.locator('#key-F1').focus()
  keyboard.focus('submit-cleared', 2, { restored: true })
  await keyboard.flush()
  expect(await nativeSubmits(page)).toBe(0)
  await expect(page.locator('#key-F1')).toBeFocused()
})

test('a receipt from an earlier edit leaves a newly focused composer alone', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await page.evaluate(async () => {
    const apiPath = '/apps/Shared/js/api.js'
    const { Client } = await import(apiPath)
    Client.Socket!.addEventListener('message', (event: MessageEvent<string>) => {
      if (JSON.parse(event.data).command !== 'KeyboardTextSent') return
      const input = document.getElementById('keyboard-voice-input') as HTMLInputElement
      input.value = ''
    })
  })
  await composer.fill('first draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
  keyboard.focus('open', 2)
  await keyboard.flush()
  await composer.click()
  await expect.poll(() => keyboard.focusMessages('request')).toHaveLength(2)
  keyboard.focus('held', 2, { request: 2 })
  await composer.fill('second draft')
  keyboard.send('KeyboardTextSent', null)
  await keyboard.flush()
  await expect(composer).toBeFocused()
  await expect(composer).toHaveValue('second draft')
})

test('a blank draft cannot hold a later native release while waiting for a receipt', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('   ')
  await page.evaluate(async () => {
    const apiPath = '/apps/Shared/js/api.js'
    const { Client } = await import(apiPath)
    Client.Socket!.addEventListener('message', (event: MessageEvent<string>) => {
      if (JSON.parse(event.data).command === 'KeyboardInputFocusReleased')
        document.getElementById('keyboard-voice-input')!.blur()
    })
  })
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await keyboard.flush()
  keyboard.send('KeyboardInputFocusReleased', { focusId: 'native-focus', reason: 'manual' })
  await expect(composer).not.toBeFocused()
})

for (const input of ['pointer', 'touch'] as const) {
  for (const restored of [true, false]) {
    test(`${input} Return gives one feedback when restore ${restored ? 'succeeds' : 'fails'}`, async ({ page, keyboard }) => {
      await keyboard.holdComposer()
      await observeReturnSound(page, keyboard)
      const composer = page.locator('#keyboard-voice-input')
      await composer.fill('draft')
      expect(await pressReturn(page, input)).toBe(true)
      await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(1)
      keyboard.operation('return', { id: keyboard.focusMessages('return')[0]!.index, taken: false })
      await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
      const nativeFeedback = () => page.evaluate(() => window.messages.filter((message) => message === 'native-return-feedback').length)
      expect(await nativeSubmits(page)).toBe(0)
      expect(await nativeFeedback()).toBe(0)
      expect(await returnSounds(page)).toBe(0)

      keyboard.focus('submit-cleared', 2, { restored })
      keyboard.focus('submit-cleared', 2, { restored })
      await expect.poll(() => keyboard.focusMessages('cleared').filter((entry) => entry.revision === 2)).toHaveLength(2)
      await expect(composer).toBeFocused()
      if (restored) {
        expect(await nativeSubmits(page)).toBe(1)
        expect(await nativeFeedback()).toBe(1)
        expect(await returnSounds(page)).toBe(0)
      } else {
        await expect(page.getByRole('status')).toHaveText('Send failed. Try again.')
        await expect(composer).toHaveValue('draft')
        await expect.poll(() => returnSounds(page)).toBe(1)
        expect(await nativeSubmits(page)).toBe(0)
        expect(await nativeFeedback()).toBe(0)
      }
    })
  }
}
