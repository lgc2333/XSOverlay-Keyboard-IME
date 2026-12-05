import { expect, test } from './browser-test'

for (const input of ['DOM', 'pointer', 'touch']) {
  for (const composing of [false, true]) {
    test(`${input} Return ${composing ? 'belongs to the IME' : 'sends once through the page'}`, async ({
      page,
      request,
    }) => {
      if (input !== 'DOM') {
        const available = await request.get('/native-keyboard-available')
        test.skip(
          !(await available.json()),
          'Requires the installed XSOverlay keyboard modules (XSOVERLAY_GAME_DIR).',
        )
      }
      await page.goto('/')
      await page.locator('#keyboard-voice-input').fill('draft')
      if (composing) {
        await page.evaluate(() =>
          window.__xsoKeyboardIme!.showComposition({
            preedit: 'ni',
            composing: true,
            candidates: [],
            selected: -1,
            selectionStart: 2,
            selectionEnd: 2,
          }),
        )
      }
      if (input === 'DOM') {
        await page.keyboard.press('Enter')
      } else {
        await page.locator('#key-RETURN').evaluate((key, input) => {
          if (input === 'pointer') {
            key.dispatchEvent(
              new PointerEvent('pointerdown', {
                bubbles: true,
                cancelable: true,
                pointerId: 1,
                pointerType: 'mouse',
              }),
            )
            key.dispatchEvent(
              new PointerEvent('pointerup', {
                bubbles: true,
                pointerId: 1,
                pointerType: 'mouse',
              }),
            )
          } else {
            const touch = new Touch({ identifier: 1, target: key })
            key.dispatchEvent(
              new TouchEvent('touchstart', {
                bubbles: true,
                cancelable: true,
                changedTouches: [touch],
                touches: [touch],
                targetTouches: [touch],
              }),
            )
            key.dispatchEvent(
              new TouchEvent('touchend', { bubbles: true, changedTouches: [touch] }),
            )
          }
        }, input)
      }
      const requests = () =>
        page.evaluate(() =>
          window.messages.filter((message) =>
            message.startsWith('return-request '),
          ),
        )
      await expect.poll(requests).toHaveLength(1)
      expect(await page.evaluate(() => window.messages)).not.toContain('native-submit')
      await expect(page.locator('#keyboard-voice-input')).toBeFocused()
      const id = Number((await requests())[0]!.split(' ').at(-1))
      await page.evaluate(
        ({ id, composing }) => {
          window.__xsoKeyboardIme!.resolveReturn(id, composing)
          window.__xsoKeyboardIme!.resolveReturn(id, composing)
        },
        { id, composing },
      )
      expect(
        (await page.evaluate(() => window.messages)).filter(
          (message) => message === 'native-submit',
        ),
      ).toHaveLength(composing ? 0 : 1)
      expect(await requests()).toHaveLength(1)
      if (composing) {
        await expect(page.locator('#keyboard-voice-input')).toBeFocused()
        await expect(page.locator('#keyboard-voice-input')).toHaveValue('draft')
      }
    })
  }
}

test('native Return modules use the installed HTTP paths and reject stale paths', async ({
  request,
}) => {
  const available = await request.get('/native-keyboard-available')
  const installed = await available.json()
  for (const name of ['keyboard-input.js', 'keyboard-audio.js']) {
    const response = await request.get(
      `/apps/UserInterface/Default/Keyboard/js/${name}`,
    )
    if (installed) expect(response.status()).toBe(200)
    else expect([200, 404]).toContain(response.status())
    if (response.ok())
      expect(response.headers()['content-type']).toContain('text/javascript')
    expect(
      (await request.get(`/UserInterface/Default/Keyboard/js/${name}`)).status(),
    ).toBe(404)
  }
  expect(
    (await request.get('/apps/UserInterface/Default/Keyboard/js/unknown.js')).status(),
  ).toBe(404)
})

test('Return sound loads the installed audio module without an audio device', async ({
  page,
  request,
}) => {
  const available = await request.get('/native-keyboard-available')
  test.skip(
    !(await available.json()),
    'Requires the installed XSOverlay keyboard modules (XSOVERLAY_GAME_DIR).',
  )
  await page.route('**/keyboard-sounds/test/soundpackSettings.json', (route) =>
    route.fulfill({ json: {} }),
  )
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined })
  })
  await page.goto('/')
  const loaded = page.waitForResponse((response) =>
    response
      .url()
      .endsWith('/apps/UserInterface/Default/Keyboard/js/keyboard-audio.js'),
  )
  await page.evaluate(() =>
    window.__xsoKeyboardIme!.playReturnSound({
      soundPack: 'test',
      audio: 'enter',
      enabled: true,
    }),
  )
  expect((await loaded).ok()).toBe(true)
})

test('Return waits for the host decision and preserves repeated DOM Enter events', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#keyboard-voice-input').fill('nihc')
  await page.keyboard.down('Enter')
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
  const request = await page.evaluate(() =>
    window.messages.find((message) => message.startsWith('return-request ')),
  )
  expect(request).toBeDefined()
  await page.evaluate(
    (request) =>
      window.__xsoKeyboardIme!.resolveReturn(Number(request!.split(' ').at(-1)), true),
    request,
  )
  await page.keyboard.down('Enter')
  expect(
    await page.evaluate(
      () =>
        window.messages.filter((message) =>
          message.startsWith('return-request '),
        ).length,
    ),
  ).toBe(2)
  await page.keyboard.up('Enter')
  await page.evaluate(() => window.__xsoKeyboardIme!.resolveReturn(2, false))
  await expect(page.locator('#keyboard-voice-input')).not.toBeFocused()
  expect(
    await page.evaluate(
      () => window.messages.filter((message) => message === 'native-submit').length,
    ),
  ).toBe(1)
})

test('losing page focus cancels the pending Return decision while its controller loads', async ({
  page,
  request,
}) => {
  const available = await request.get('/native-keyboard-available')
  test.skip(
    !(await available.json()),
    'Requires the installed XSOverlay keyboard modules (XSOVERLAY_GAME_DIR).',
  )
  const moduleUrl = '/apps/UserInterface/Default/Keyboard/js/keyboard-input.js'
  let unblock = (): void => {}
  const blocked = new Promise<void>((resolve) => {
    unblock = resolve
  })
  let loading = (): void => {}
  const started = new Promise<void>((resolve) => {
    loading = resolve
  })
  await page.route(`**${moduleUrl}`, async (route) => {
    const response = await route.fetch()
    loading()
    await blocked
    await route.fulfill({ response })
  })
  await page.goto('/')
  await page.locator('#keyboard-voice-input').focus()
  await page.locator('#key-RETURN').click()
  await started
  const requests = await page.evaluate(() =>
    window.messages.filter((message) => message.startsWith('return-request ')),
  )
  expect(requests).toHaveLength(1)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.evaluate(
    (id) => window.__xsoKeyboardIme!.resolveReturn(id, false),
    Number(requests[0]!.split(' ').at(-1)),
  )
  unblock()
  await page.evaluate(async (moduleUrl) => {
    await import(moduleUrl)
    await new Promise(requestAnimationFrame)
  }, moduleUrl)
  expect(
    await page.evaluate(() =>
      window.messages.filter((message) =>
        message.startsWith('return-request '),
      ),
    ),
  ).toEqual(requests)
  expect(await page.evaluate(() => window.messages)).not.toContain('native-submit')
})

for (const input of ['pointer', 'touch'] as const) {
  for (const failure of [false, true]) {
    test(`${input} Return reaches the host before its controller ${failure ? 'fails' : 'loads'}`, async ({
      page,
      request,
    }) => {
      const available = await request.get('/native-keyboard-available')
      test.skip(
        !(await available.json()),
        'Requires the installed XSOverlay keyboard modules (XSOVERLAY_GAME_DIR).',
      )
      const moduleUrl = '/apps/UserInterface/Default/Keyboard/js/keyboard-input.js'
      let unblock = (): void => {}
      const blocked = new Promise<void>((resolve) => {
        unblock = resolve
      })
      let loading = (): void => {}
      const started = new Promise<void>((resolve) => {
        loading = resolve
      })
      await page.route(`**${moduleUrl}`, async (route) => {
        const response = await route.fetch()
        loading()
        await blocked
        if (failure) {
          await route.fulfill({
            contentType: 'text/javascript',
            body: 'throw new Error("repeat controller unavailable")',
          })
        } else {
          await route.fulfill({ response })
        }
      })
      await page.goto('/')
      await page.locator('#keyboard-voice-input').fill('draft')
      const press = () =>
        page.locator('#key-RETURN').evaluate((key, input) => {
          const down =
            input === 'pointer'
              ? new PointerEvent('pointerdown', {
                  bubbles: true,
                  cancelable: true,
                  pointerId: 7,
                  pointerType: 'mouse',
                })
              : new TouchEvent('touchstart', {
                  bubbles: true,
                  cancelable: true,
                  changedTouches: [new Touch({ identifier: 7, target: key })],
                })
          key.dispatchEvent(down)
          key.dispatchEvent(
            input === 'pointer'
              ? new PointerEvent('pointerup', {
                  bubbles: true,
                  pointerId: 7,
                  pointerType: 'mouse',
                })
              : new TouchEvent('touchend', {
                  bubbles: true,
                  changedTouches: [new Touch({ identifier: 7, target: key })],
                }),
          )
          return {
            prevented: down.defaultPrevented,
            requests: window.messages.filter((message) =>
              message.startsWith('return-request '),
            ),
          }
        }, input)
      const immediate = await press()
      expect(immediate.prevented).toBe(true)
      expect(immediate.requests).toHaveLength(1)
      await started
      const id = Number(immediate.requests[0]!.split(' ').at(-1))
      await page.evaluate((id) => {
        window.__xsoKeyboardIme!.resolveReturn(id, true)
        window.__xsoKeyboardIme!.resolveReturn(id, true)
      }, id)
      expect(
        (await page.evaluate(() => window.messages)).filter((message) =>
          message.startsWith('xso-keyboard-ime return-feedback '),
        ),
      ).toHaveLength(1)
      const loaded = page.waitForEvent('console', {
        predicate: (message) =>
          message
            .text()
            .includes(
              failure ? 'Return repeat unavailable' : 'Return controller ready',
            ),
      })
      unblock()
      await loaded
      expect(
        await page.evaluate(() =>
          window.messages.filter((message) =>
            message.startsWith('return-request '),
          ),
        ),
      ).toEqual(immediate.requests)
      expect(await page.evaluate(() => window.messages)).not.toContain('native-submit')
      await expect(page.locator('#keyboard-voice-input')).toBeFocused()
      await expect(page.locator('#keyboard-voice-input')).toHaveValue('draft')
      if (failure) {
        const next = await press()
        expect(next.requests).toHaveLength(2)
        const nextId = Number(next.requests[1]!.split(' ').at(-1))
        await page.evaluate((id) => {
          window.__xsoKeyboardIme!.resolveReturn(id, false)
          window.__xsoKeyboardIme!.resolveReturn(id, false)
        }, nextId)
        expect(
          (await page.evaluate(() => window.messages)).filter(
            (message) => message === 'native-submit',
          ),
        ).toHaveLength(1)
      }
    })
  }
}

test('held VR Return keeps producing host requests and stops on release', async ({
  page,
  request,
}) => {
  const available = await request.get('/native-keyboard-available')
  test.skip(
    !(await available.json()),
    'Requires the installed XSOverlay keyboard modules (XSOVERLAY_GAME_DIR).',
  )
  await page.goto('/')
  await page.locator('#keyboard-voice-input').focus()
  await page.evaluate(() => {
    const host = window.__xsoKeyboardImeHost!
    const post = host.postMessage
    host.postMessage = (message) => {
      if (message.kind === 'focus' && message.body.kind === 'return') {
        const id = message.body.index
        queueMicrotask(() => window.__xsoKeyboardIme!.resolveReturn(id, true))
      }
      return post(message)
    }
  })
  await page.locator('#key-RETURN').hover()
  await page.mouse.down()
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.messages.filter((message) =>
            message.startsWith('return-request '),
          ).length,
      ),
    )
    .toBeGreaterThanOrEqual(3)
  await page.mouse.up()
  const released = await page.evaluate(
    () =>
      window.messages.filter((message) =>
        message.startsWith('return-request '),
      ).length,
  )
  await page.waitForTimeout(150)
  expect(
    await page.evaluate(
      () =>
        window.messages.filter((message) =>
          message.startsWith('return-request '),
        ).length,
    ),
  ).toBe(released)
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
  expect(await page.evaluate(() => window.messages)).not.toContain('native-submit')
  expect(
    await page.evaluate(
      () =>
        window.messages.filter((message) =>
          message.startsWith('xso-keyboard-ime return-feedback '),
        ).length,
    ),
  ).toBe(1)
})
