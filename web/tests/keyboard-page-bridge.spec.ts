import { expect, test } from './browser-test'

test('the production bridge resumes reporting after XSOverlay replaces its socket', async ({ page, keyboard }) => {
  const [stale] = keyboard.readyBridges()
  await keyboard.bind()
  await keyboard.connect()
  await expect.poll(keyboard.readyBridges).toHaveLength(2)
  const current = keyboard.readyBridges().at(-1)
  expect(current).not.toBe(stale)

  keyboard.operation('bind', { document: 'old-socket', generation: 9 }, stale)
  keyboard.operation('bind', { document: 'old-generation', generation: 1 })
  await keyboard.bind('current-document', 2)
  expect(keyboard.messages('bound')).toEqual(['document-a', 'current-document'])

  await page.evaluate(() => {
    const toggle = document.createElement('button')
    toggle.id = 'keyboard-toolbar-button-vrc'
    toggle.setAttribute('aria-pressed', 'true')
    document.body.append(toggle)
  })
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('draft')
  await expect.poll(() => keyboard.messages('chatbox').at(-1)).toMatchObject({ active: true, text: 'draft' })

  keyboard.operation('armNativeKey', { id: '4', key: 0x08, up: false })
  await expect.poll(() => keyboard.messages('nativeArmed')).toEqual([{ id: '4', ok: true }])
  await composer.press('Backspace')
  await expect.poll(() => keyboard.messages('nativeDone')).toEqual([{ id: '4', result: 'observed' }])
  await expect(composer).toHaveValue('draf')
  expect(keyboard.reports()).toEqual(expect.arrayContaining([
    { bridge: current, kind: 'bound', body: 'current-document' },
    { bridge: current, kind: 'chatbox', body: expect.objectContaining({ active: true, text: 'draft' }) },
    { bridge: current, kind: 'nativeDone', body: { id: '4', result: 'observed' } },
  ]))
})

test('clearing the composer releases the native keyboard owner before acknowledging the clear', async ({ page, request, keyboard }) => {
  const apiPath = '/apps/Shared/js/api.js'
  test.skip(!(await request.get(apiPath)).ok(), 'Requires the installed XSOverlay API module.')
  const composer = page.locator('#keyboard-voice-input')
  const other = page.locator('#key-F1')
  await composer.evaluate(async (input, apiPath) => {
    const api = await import(apiPath)
    input.addEventListener('focus', () => api.RequestKeyboardInputFocus(input))
  }, apiPath)

  keyboard.send('UpdateOverlayIDs', { [page.url()]: '42' })
  await keyboard.holdComposer()
  const owners = () => keyboard.commands.filter((message) => message.command === 'RequestKeyboardInputFocus')
  await expect.poll(owners).toHaveLength(1)
  const { focusId } = JSON.parse(owners()[0]!.jsonData!)
  keyboard.send('KeyboardInputFocusGranted', { focusId })

  await other.focus()
  await expect.poll(() => keyboard.focusMessages('cancel-focus')).toHaveLength(1)
  const releases = () => keyboard.commands.filter((message) => message.command === 'ReleaseKeyboardInputFocus')
  expect(releases()).toHaveLength(0)
  keyboard.focus('clear', 2)
  keyboard.focus('clear', 2)
  await expect.poll(() => keyboard.focusMessages('cleared').filter((entry) => entry.revision === 2)).toHaveLength(2)
  expect(releases().map((message) => JSON.parse(message.jsonData!))).toEqual([{ focusId }])
  const cleared = keyboard.commands.findIndex((message) => {
    if (message.command !== 'XSOverlayKeyboardImePage') return false
    const envelope = JSON.parse(message.jsonData!)
    return envelope.body?.kind === 'cleared' && envelope.body.revision === 2
  })
  expect(cleared).toBeGreaterThan(keyboard.commands.indexOf(releases()[0]!))
  await expect(other).toBeFocused()

  keyboard.focus('open', 2)
  await composer.click()
  await expect.poll(owners).toHaveLength(2)
  expect(JSON.parse(owners()[1]!.jsonData!).focusId).not.toBe(focusId)
  keyboard.send('KeyboardInputFocusReleased', { focusId })
  await expect(composer).toBeFocused()
})
