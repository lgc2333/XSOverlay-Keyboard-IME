import { expect, test } from './browser-test'

declare global {
  interface Window {
    nativeChatbox: {
      deferBlur?: boolean
      speech: {
        captureVoiceInsertion: () => void
        applyVoiceTranscript: () => void
      }
      state: { VoiceSessionId: string; VoicePartialTranscript: string }
    }
  }
}

test.beforeEach(async ({ page, request, keyboard }) => {
  test.skip(
    !(await (await request.get('/native-keyboard-available')).json()),
    'Requires installed XSOverlay modules.',
  )

  await page.evaluate(async () => {
    const apiPath = '/apps/Shared/js/api.js'
    const { Client, Send } = await import(apiPath)
    const prefix = '/apps/UserInterface/Default/Keyboard/js/'
    const { createKeyboardState } = await import(`${prefix}keyboard-state.js`)
    const { createKeyboardSpeechComposer } = await import(
      `${prefix}keyboard-speech-composer.js`
    )
    const { createKeyboardSpeechView } = await import(
      `${prefix}keyboard-speech-view.js`
    )
    const state = createKeyboardState()
    state.Configuration = { vrChatActive: true, vrChatOscAvailable: true }
    state.VrcComposerDestination = true
    const container = document.getElementById('keyboard-container')!
    container.replaceChildren()
    const toggle = document.createElement('button')
    toggle.id = 'keyboard-toolbar-button-vrc'
    state.VrcToggle = toggle
    container.append(toggle)
    let updateToolbar = (): void => {}
    const speech = createKeyboardSpeechComposer({
      state,
      commands: { SendVRChatChatboxText: 'SendVRChatChatboxText' },
      send: (command: string, json: string) => {
        window.messages.push(`${command}:${json}`)
        Send(command, json, null)
      },
      releaseKeyboardInputFocus: () => {
        if (!window.nativeChatbox.deferBlur)
          document.getElementById('keyboard-voice-input')!.blur()
      },
      updateToolbar: () => updateToolbar(),
    })
    const view = createKeyboardSpeechView({
      state,
      createControl: (id: string) =>
        Object.assign(document.createElement('button'), { id, textContent: id }),
      bindPress: (button: HTMLButtonElement, callback: () => void) =>
        button.addEventListener('click', callback),
      bindLocalizedTooltip: () => {},
      isVRChatActive: speech.isVRChatActive,
      isVRChatOscAvailable: speech.isVRChatOscAvailable,
      sendComposerText: speech.sendComposerText,
      clearComposer: speech.clearComposer,
    })
    updateToolbar = view.updateToolbar
    view.render(container)
    Client.Socket!.addEventListener('message', (event: MessageEvent<string>) => {
      const message = JSON.parse(event.data)
      if (message.command === 'VRChatChatboxTextResult')
        speech.handleVRChatChatboxTextResult(JSON.parse(message.jsonData))
    })
    window.nativeChatbox = { speech, state }
  })
  await page.locator('#keyboard-voice-input').focus()
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(true)
})

test('native provisional speech reaches the broadcast bridge without input events', async ({ page, keyboard }) => {
  await page.evaluate(() => {
    const { speech, state } = window.nativeChatbox
    speech.captureVoiceInsertion()
    state.VoiceSessionId = 'test-voice-session'
    state.VoicePartialTranscript = 'provisional voice'
    speech.applyVoiceTranscript()
  })
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('provisional voice')
  await expect.poll(() => keyboard.messages('chatbox').at(-1)?.text).toBe('provisional voice')
})

test('native Enter clears only after success and keeps overlength text local', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  const sends = () => page.evaluate(() => window.messages.filter((message) => message.startsWith('SendVRChatChatboxText:')))
  await input.fill('native formal send')
  await input.press('Enter')
  await expect(input).toHaveValue('native formal send')
  await expect(input).toHaveAttribute('aria-busy', 'true')
  expect(await sends()).toEqual(['SendVRChatChatboxText:{"text":"native formal send"}'])

  keyboard.send('VRChatChatboxTextResult', { success: true })
  await expect(input).toHaveValue('')
  await input.fill('a'.repeat(145))
  await expect(page.getByRole('status')).toHaveText('VRChat chatbox text must be 144 characters or fewer.')
  await input.press('Enter')
  await expect(input).toHaveValue('a'.repeat(145))
  await expect(input).toBeFocused()
  expect(await sends()).toHaveLength(1)
})

test('an unsuccessful native send preserves the draft and shows the original failure', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  await input.fill('keep this draft')
  await input.press('Enter')
  await expect(input).toHaveAttribute('aria-busy', 'true')

  const reason = 'The VRChat OSC service is unavailable.'
  keyboard.send('VRChatChatboxTextResult', { success: false, message: reason })
  keyboard.operation('chatbox', { revision: 1, success: false, error: reason })
  await expect(input).toHaveValue('keep this draft')
  await expect(input).toBeFocused()
  await expect(page.locator('#keyboard-ime-notice')).toHaveText(reason)
  await input.press('Enter')
  await expect(input).toHaveAttribute('aria-busy', 'true')
  await expect(input).toBeFocused()
  await expect(page.locator('#keyboard-ime-notice')).toHaveText(reason)
  keyboard.send('VRChatChatboxTextResult', { success: true })
  keyboard.operation('chatbox', { revision: 2, success: true, error: null })
  await expect(input).not.toBeFocused()
  await expect(page.locator('#keyboard-ime-notice')).toHaveCount(0)
})

test('a mixed native result ends the edit and still displays the final failure', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('draft')
  await expect.poll(() => keyboard.messages('chatbox').at(-1)).toMatchObject({ active: true, text: 'draft' })

  const reason = 'The VRChat OSC service is unavailable.'
  keyboard.operation('chatbox', { revision: 1, success: true, error: reason })
  await expect.poll(() => keyboard.messages('chatbox').at(-1)).toMatchObject({ revision: 1, active: false })
  await expect(page.locator('#keyboard-ime-notice')).toHaveText(reason)
})

test('a deferred ChatBox send blurs and recovers the same draft on failure', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const input = page.locator('#keyboard-voice-input')
  await input.fill('formal send')
  await input.press('Enter')
  await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(1)
  keyboard.operation('return', { id: keyboard.focusMessages('return')[0]!.index, taken: false })
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect(input).toHaveAttribute('aria-busy', 'true')
  await expect(input).not.toBeFocused()
  keyboard.focus('open', 2)
  keyboard.send('KeyboardTextSent', null)
  await keyboard.flush()
  expect(keyboard.focusMessages('recover-submit')).toHaveLength(0)
  const message = 'The VRChat OSC service is unavailable.'
  keyboard.send('VRChatChatboxTextResult', { success: false, message })
  await expect.poll(() => keyboard.focusMessages('recover-submit')).toHaveLength(1)
  keyboard.focus('held', 2, { request: 2 })
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('formal send')
  await expect(page.getByRole('status')).toHaveText(message)

  await input.press('Enter')
  await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(2)
  keyboard.operation('return', { id: keyboard.focusMessages('return')[1]!.index, taken: false })
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(2)
  keyboard.focus('submit-cleared', 3, { restored: true })
  await expect(input).toHaveAttribute('aria-busy', 'true')
  keyboard.send('VRChatChatboxTextResult', { success: true })
  await expect(input).toHaveValue('')
  await expect(input).not.toBeFocused()
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('matching focus confirmation reopens a draft after a preceding success refresh', async ({ page, keyboard }) => {
  const input = page.locator('#keyboard-voice-input')
  await keyboard.holdComposer()
  await input.fill('earlier message')
  await input.press('Enter')
  await expect.poll(() => keyboard.focusMessages('return')).toHaveLength(1)
  keyboard.operation('return', { id: keyboard.focusMessages('return')[0]!.index, taken: false })
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect(input).toHaveAttribute('aria-busy', 'true')
  await expect(input).not.toBeFocused()
  keyboard.focus('open', 2)
  keyboard.send('VRChatChatboxTextResult', { success: true })
  await expect(input).toHaveValue('')

  await input.click()
  await expect.poll(() => keyboard.focusMessages('request')).toHaveLength(2)
  await input.fill('new draft')
  const snapshot = () => keyboard.messages('chatbox').at(-1)
  await expect.poll(snapshot).toMatchObject({ revision: 0, active: true, text: 'new draft' })

  keyboard.operation('chatbox', { revision: 1, success: true, error: null })
  await expect.poll(snapshot).toMatchObject({ revision: 1, active: false, text: 'new draft' })

  keyboard.focus('held', 2, { request: 1 })
  await input.fill('newer draft')
  await expect.poll(snapshot).toMatchObject({ revision: 1, active: false, text: 'newer draft' })

  keyboard.focus('held', 2, { request: 2 })
  await expect.poll(snapshot).toMatchObject({ revision: 1, active: true, text: 'newer draft' })
})

for (const refreshFirst of [true, false]) {
  test(`successful send stays inactive before delayed native blur (refresh first: ${refreshFirst})`, async ({ page, keyboard }) => {
    await page.evaluate(() => { window.nativeChatbox.deferBlur = true })
    const input = page.locator('#keyboard-voice-input')
    await input.fill('formal send')
    await input.press('Enter')
    await expect(input).toHaveAttribute('aria-busy', 'true')
    const refresh = () => keyboard.operation('chatbox', { revision: 1, success: true, error: null })
    if (refreshFirst) {
      refresh()
      await expect.poll(() => keyboard.messages('chatbox').at(-1)?.revision).toBe(1)
    }
    keyboard.send('VRChatChatboxTextResult', { success: true })
    await expect(input).toHaveValue('')
    if (!refreshFirst) refresh()

    await expect(input).toBeFocused()
    await input.fill('input before native blur')
    await expect.poll(() => keyboard.messages('chatbox').at(-1)).toMatchObject({ text: 'input before native blur', active: false, revision: 1 })
    expect(keyboard.messages('chatbox').filter((state) => state.revision === 1).every((state) => !state.active)).toBe(true)

    // Programmatic focus and toolbar updates do not begin another edit.
    await keyboard.openComposer()
    await input.focus()
    await input.fill('programmatic focus')
    await expect.poll(() => keyboard.messages('chatbox').at(-1)).toMatchObject({ text: 'programmatic focus', active: false })
    await input.click()
    await expect.poll(() => keyboard.messages('chatbox').at(-1)?.active).toBe(true)
  })
}
