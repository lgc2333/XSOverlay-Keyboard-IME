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
  await expect(composer).not.toBeFocused()
  keyboard.send('KeyboardTextSent', null)
  await expect(composer).not.toBeFocused()
})

for (const action of ['Send button', 'Return'] as const) {
  test(`${action} receipt still clears the sent draft when the view loses focus`, async ({ page, keyboard }) => {
    await keyboard.holdComposer()
    const composer = page.locator('#keyboard-voice-input')
    const speechModule = '/apps/UserInterface/Default/Keyboard/js/keyboard-speech-composer.js'
    test.skip(!(await page.request.get(speechModule)).ok(), 'Requires the installed XSOverlay composer module.')
    await page.evaluate(async (moduleUrl) => {
      const apiPath = '/apps/Shared/js/api.js'
      const { Client } = await import(apiPath)
      const { createKeyboardSpeechComposer } = await import(moduleUrl)
      const state = { VoiceInput: document.getElementById('keyboard-voice-input') }
      const speech = createKeyboardSpeechComposer({ state })
      Client.Socket!.addEventListener('message', (event: MessageEvent<string>) => {
        if (JSON.parse(event.data).command === 'KeyboardTextSent') speech.onKeyboardTextSent()
      })
    }, speechModule)
    await composer.fill('draft')
    if (action === 'Return') {
      await pressReturn(page, 'pointer')
      await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(1)
      keyboard.operation('return', { id: keyboard.focusMessages('return')[0]!.index, taken: false })
    } else {
      await page.locator('#keyboard-voice-send').click()
    }
    await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
    keyboard.focus('submit-cleared', 2, { restored: true })
    await expect.poll(() => nativeSubmits(page)).toBe(1)
    if (action === 'Send button') await composer.click({ button: 'right' })
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    keyboard.send('KeyboardTextSent', null)
    await expect(composer).toHaveValue('')
  })
}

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
  await expect(composer).not.toBeFocused()
  await expect(composer).toHaveValue('draft')
  expect(await nativeSubmits(page)).toBe(0)
  keyboard.focus('open', 2)
  await expect.poll(() => keyboard.focusMessages('recover-submit')).toHaveLength(1)
  keyboard.focus('held', 2, { request: 2 })
  await expect(composer).toBeFocused()
  expect(await nativeSubmits(page)).toBe(0)
})

test('a failed foreground handoff lets the composer recover its existing virtual keyboard owner', async ({ page, keyboard }) => {
  test.skip(!(await (await page.request.get('/native-keyboard-available')).json()), 'Requires the installed XSOverlay keyboard modules.')
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.evaluate(async () => {
    const apiPath = '/apps/Shared/js/api.js'
    const { RequestKeyboardInputFocus } = await import(apiPath)
    RequestKeyboardInputFocus(document.getElementById('keyboard-voice-input')!)
  })
  await pressReturn(page, 'DOM')
  await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(1)
  keyboard.operation('return', { id: keyboard.focusMessages('return')[0]!.index, taken: false })
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: false })
  keyboard.focus('open', 2)
  await expect.poll(() => keyboard.focusMessages('recover-submit')).toHaveLength(1)
  expect(keyboard.commands.some(({ command }) => command === 'ReleaseKeyboardInputFocus')).toBe(false)
  keyboard.focus('held', 2, { request: 2 })
  await expect(composer).toBeFocused()
  await expect(composer).toHaveValue('draft')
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
  await keyboard.flush()
  expect(await nativeSubmits(page)).toBe(0)
  await expect.poll(() => keyboard.focusMessages('recover-submit')).toHaveLength(1)
  keyboard.focus('held', 2, { request: 2 })
  await expect(composer).toBeFocused()
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(2)
  keyboard.focus('submit-cleared', 3, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
  await expect(composer).not.toBeFocused()
  await expect(page.getByRole('status')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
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

test('changing the destination before restoration cancels the deferred send', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.evaluate(() => {
    const toggle = document.createElement('button')
    toggle.id = 'keyboard-toolbar-button-vrc'
    toggle.setAttribute('aria-pressed', 'true')
    toggle.textContent = 'ChatBox'
    toggle.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      toggle.setAttribute('aria-pressed', 'false')
    })
    document.getElementById('keyboard-composer-wrap')!.append(toggle)
  })
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toMatchObject([{ chatbox: true }])
  await page.locator('#keyboard-toolbar-button-vrc').click()
  await expect(composer).toBeFocused()
  keyboard.focus('submit-cleared', 2, { restored: true })
  await keyboard.flush()
  expect(await nativeSubmits(page)).toBe(0)
  await expect(composer).toHaveValue('draft')
})

test('editing the draft before a failed handoff cancels automatic recovery', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('old draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  await composer.fill('new draft')
  keyboard.focus('submit-cleared', 2, { restored: false })
  keyboard.focus('open', 2)
  await keyboard.flush()
  expect(keyboard.focusMessages('recover-submit')).toHaveLength(0)
  await expect(composer).toHaveValue('new draft')
})

test('an explicit composer click cancels queued recovery before admission opens', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: false })
  await expect(composer).not.toBeFocused()
  await composer.click()
  keyboard.focus('open', 2)
  await keyboard.flush()
  expect(keyboard.focusMessages('recover-submit')).toHaveLength(0)
})

test('a pending send receipt does not capture Return outside the composer', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect(composer).not.toBeFocused()
  await page.locator('#key-F1').focus()
  expect(await pressReturn(page, 'pointer')).toBe(false)
})

test('moving focus during recovery leaves the newly focused control alone', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  await page.locator('#keyboard-voice-input').fill('draft')
  await page.locator('#keyboard-voice-send').click()
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: false })
  await expect(page.getByRole('status')).toHaveText('Send failed. Try again.')
  keyboard.focus('open', 2)
  await expect.poll(() => keyboard.focusMessages('recover-submit')).toHaveLength(1)
  await page.locator('#key-F1').focus()
  keyboard.focus('held', 2, { request: 2 })
  await keyboard.flush()
  await expect(page.locator('#key-F1')).toBeFocused()
  expect(await nativeSubmits(page)).toBe(0)
})

for (const edit of ['typing', 'dictation'] as const) {
  test(`a receipt from an earlier edit preserves a new draft from ${edit}`, async ({ page, keyboard }) => {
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
    if (edit === 'typing') {
      await composer.click()
      await expect.poll(() => keyboard.focusMessages('request')).toHaveLength(2)
      keyboard.focus('held', 2, { request: 2 })
      await composer.fill('second draft')
    } else {
      // Native dictation replaces the draft without a DOM input event.
      await composer.evaluate((input: HTMLInputElement) => { input.value = 'second draft' })
    }
    keyboard.send('KeyboardTextSent', null)
    await keyboard.flush()
    if (edit === 'typing') await expect(composer).toBeFocused()
    await expect(composer).toHaveValue('second draft')
  })
}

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
  keyboard.focus('open', 2)
  await keyboard.flush()
  expect(keyboard.focusMessages('recover-submit')).toHaveLength(0)
  keyboard.send('KeyboardInputFocusReleased', { focusId: 'native-focus', reason: 'manual' })
  await expect(composer).not.toBeFocused()
})

for (const input of ['pointer', 'touch'] as const) {
  for (const restored of [true, false]) {
    test(`${input} Return gives feedback once per press when restore ${restored ? 'succeeds' : 'fails'}`, async ({ page, keyboard }) => {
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
      await expect(composer).not.toBeFocused()
      if (restored) {
        expect(await nativeSubmits(page)).toBe(1)
        expect(await nativeFeedback()).toBe(1)
        expect(await returnSounds(page)).toBe(0)
      } else {
        await expect(page.getByRole('status')).toHaveText('Send failed. Try again.')
        await expect(composer).toHaveValue('draft')
        await expect.poll(() => returnSounds(page)).toBe(1)
        keyboard.focus('open', 2)
        await keyboard.flush()
        expect(await pressReturn(page, input)).toBe(true)
        await expect.poll(() => returnSounds(page)).toBe(2)
        expect(keyboard.focusMessages('return')).toHaveLength(1)
        expect(await nativeSubmits(page)).toBe(0)
        expect(await nativeFeedback()).toBe(0)
      }
    })
  }
}
