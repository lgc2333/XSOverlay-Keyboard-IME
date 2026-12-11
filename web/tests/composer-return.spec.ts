import { expect, test } from './browser-test'
import { nativeSubmits, observeReturnSound, pressReturn, returnSounds } from './return-key'
import type { KeyboardPage } from './overlay-page'

const inputModule = '/apps/UserInterface/Default/Keyboard/js/keyboard-input.js'
const audioModule = '/apps/UserInterface/Default/Keyboard/js/keyboard-audio.js'

function returnRequests(keyboard: KeyboardPage) {
  return keyboard.focusMessages('return')
}

function decideReturn(keyboard: KeyboardPage, id: number, taken: boolean) {
  keyboard.operation('return', { id, taken })
}

for (const input of ['DOM', 'pointer', 'touch'] as const) {
  for (const taken of [false, true]) {
    test(`${input} Return ${taken ? 'keeps the draft when the host takes it' : 'waits for restoration before one native send'}`, async ({
      page, keyboard,
    }) => {
      await keyboard.holdComposer()
      if (input !== 'DOM') await observeReturnSound(page, keyboard)
      const composer = page.locator('#keyboard-voice-input')
      await composer.fill('draft')

      await pressReturn(page, input)
      await expect.poll(() => returnRequests(keyboard)).toMatchObject([
        { document: 'document-a', revision: 1, request: 1 },
      ])
      expect(await nativeSubmits(page)).toBe(0)
      await expect(composer).toBeFocused()
      const id = returnRequests(keyboard)[0]!.index
      decideReturn(keyboard, id, taken)
      decideReturn(keyboard, id, taken)

      if (taken) {
        if (input !== 'DOM') await expect.poll(() => returnSounds(page)).toBe(1)
        await expect(composer).toBeFocused()
        await expect(composer).toHaveValue('draft')
      } else {
        await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
        expect(await nativeSubmits(page)).toBe(0)
        keyboard.focus('submit-cleared', 2, { restored: true })
        await expect.poll(() => nativeSubmits(page)).toBe(1)
        keyboard.send('KeyboardTextSent', null)
        await expect(composer).not.toBeFocused()
      }
      expect(keyboard.focusMessages('submit')).toHaveLength(taken ? 0 : 1)
      expect(await nativeSubmits(page)).toBe(taken ? 0 : 1)
      expect(returnRequests(keyboard)).toHaveLength(1)
    })
  }
}

test('a taken Return loads the installed audio module and sound pack', async ({ page, request, keyboard }) => {
  test.skip(!(await request.get(audioModule)).ok(), 'Requires the installed XSOverlay audio module.')
  await page.route('**/keyboard-sounds/test/soundpackSettings.json', (route) => route.fulfill({ json: {} }))
  keyboard.send('UpdateKeyboardConfiguration', { soundPacks: ['test'] })
  keyboard.send('UpdateSettings', { KeyboardTypingSounds: true, KeyboardSoundpackIndex: 0 })
  await keyboard.holdComposer()
  const moduleLoaded = page.waitForResponse((response) => response.url().endsWith(audioModule))
  const packLoaded = page.waitForResponse((response) => response.url().endsWith('/keyboard-sounds/test/soundpackSettings.json'))

  await pressReturn(page, 'pointer')
  await expect.poll(() => returnRequests(keyboard)).toHaveLength(1)
  decideReturn(keyboard, returnRequests(keyboard)[0]!.index, true)

  expect((await moduleLoaded).ok()).toBe(true)
  expect((await packLoaded).ok()).toBe(true)
  expect(keyboard.commands).toContainEqual(expect.objectContaining({ command: 'PrepareKeyboardSounds', rawData: 'test' }))
})

test('Return waits for the host decision and preserves repeated DOM Enter events', async ({ page, keyboard }) => {
  await keyboard.holdComposer()
  const composer = page.locator('#keyboard-voice-input')
  await composer.fill('nihc')
  await page.keyboard.down('Enter')
  await expect.poll(() => returnRequests(keyboard)).toHaveLength(1)
  await expect(composer).toBeFocused()
  decideReturn(keyboard, returnRequests(keyboard)[0]!.index, true)

  await page.keyboard.down('Enter')
  await expect.poll(() => returnRequests(keyboard)).toHaveLength(2)
  await page.keyboard.up('Enter')
  decideReturn(keyboard, returnRequests(keyboard)[1]!.index, false)
  await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
  expect(await nativeSubmits(page)).toBe(0)
  keyboard.focus('submit-cleared', 2, { restored: true })
  await expect.poll(() => nativeSubmits(page)).toBe(1)
  keyboard.send('KeyboardTextSent', null)
  await expect(composer).not.toBeFocused()
})

test('losing page focus cancels pending Return while the installed controller loads', async ({ page, request, keyboard }) => {
  test.skip(!(await request.get(inputModule)).ok(), 'Requires the installed XSOverlay keyboard input module.')
  const { started, unblock } = await delayController(page)
  await keyboard.holdComposer()
  await page.locator('#key-RETURN').click()
  await started
  await expect.poll(() => returnRequests(keyboard)).toHaveLength(1)
  const [pending] = returnRequests(keyboard)
  const loaded = page.waitForResponse((response) => response.url().endsWith(inputModule))
  const settled = controllerSettled(page, false)

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(() => keyboard.focusMessages('cancel-focus')).toMatchObject([{ cancelReason: 'window-blur' }])
  decideReturn(keyboard, pending!.index, false)
  await keyboard.flush()
  unblock()
  expect((await loaded).ok()).toBe(true)
  await settled
  await keyboard.flush()

  expect(await nativeSubmits(page)).toBe(0)
  expect(keyboard.focusMessages('submit')).toHaveLength(0)
  expect(returnRequests(keyboard)).toEqual([pending])
})

for (const input of ['pointer', 'touch'] as const) {
  for (const failure of [false, true]) {
    test(`${input} Return reaches the host before its controller ${failure ? 'fails' : 'loads'}`, async ({ page, request, keyboard }) => {
      if (!failure)
        test.skip(!(await request.get(inputModule)).ok(), 'Requires the installed XSOverlay keyboard input module.')
      const { started, unblock } = await delayController(page, failure)
      await keyboard.holdComposer()
      await observeReturnSound(page, keyboard)
      const composer = page.locator('#keyboard-voice-input')
      await composer.fill('draft')

      expect(await pressReturn(page, input)).toBe(true)
      await expect.poll(() => returnRequests(keyboard)).toHaveLength(1)
      await started
      const [first] = returnRequests(keyboard)
      decideReturn(keyboard, first!.index, true)
      decideReturn(keyboard, first!.index, true)
      await expect.poll(() => returnSounds(page)).toBe(1)
      const loaded = page.waitForResponse((response) => response.url().endsWith(inputModule))
      const settled = controllerSettled(page, failure)
      unblock()
      expect((await loaded).ok()).toBe(true)
      await settled
      await keyboard.flush()

      expect(returnRequests(keyboard)).toEqual([first])
      expect(await nativeSubmits(page)).toBe(0)
      await expect(composer).toBeFocused()
      await expect(composer).toHaveValue('draft')
      if (failure) {
        await pressReturn(page, input)
        await expect.poll(() => returnRequests(keyboard)).toHaveLength(2)
        decideReturn(keyboard, returnRequests(keyboard)[1]!.index, false)
        await expect.poll(() => keyboard.focusMessages('submit')).toHaveLength(1)
        keyboard.focus('submit-cleared', 2, { restored: true })
        await expect.poll(() => nativeSubmits(page)).toBe(1)
      }
    })
  }
}

test('held VR Return keeps producing host requests and stops on release', async ({ page, request, keyboard }) => {
  test.skip(!(await request.get(inputModule)).ok(), 'Requires the installed XSOverlay keyboard input module.')
  await keyboard.holdComposer()
  await observeReturnSound(page, keyboard)
  await page.locator('#key-RETURN').hover()
  await page.mouse.down()
  for (let index = 0; index < 3; index++) {
    await expect.poll(() => returnRequests(keyboard).length).toBeGreaterThan(index)
    decideReturn(keyboard, returnRequests(keyboard)[index]!.index, true)
  }
  await page.mouse.up()
  const released = returnRequests(keyboard).length
  // Observe through several repeat periods after release.
  await page.waitForTimeout(150)
  expect(returnRequests(keyboard)).toHaveLength(released)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
  expect(await nativeSubmits(page)).toBe(0)
  expect(await returnSounds(page)).toBe(1)
})

async function delayController(page: import('@playwright/test').Page, failure = false) {
  let unblock!: () => void
  const blocked = new Promise<void>((resolve) => { unblock = resolve })
  let loading!: () => void
  const started = new Promise<void>((resolve) => { loading = resolve })
  await page.route(`**${inputModule}`, async (route) => {
    loading()
    await blocked
    if (failure)
      await route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("repeat controller unavailable")' })
    else
      await route.continue()
  })
  return { started, unblock }
}

function controllerSettled(page: import('@playwright/test').Page, failure: boolean) {
  const diagnostic = failure ? 'Return repeat unavailable' : 'Return controller ready'
  return page.waitForEvent('console', { predicate: (message) => message.text().includes(diagnostic) })
}
