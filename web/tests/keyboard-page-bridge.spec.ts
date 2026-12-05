import { expect, test } from './browser-test'

test('the production bridge forwards messages again after XSOverlay replaces its socket', async ({
  page,
}) => {
  const fixture = `
    export const ApiObject = { sender: 'systemui_keyboard' }
    export const Client = { Socket: null }
    export function Send(command, json) {
      const envelope = JSON.parse(json)
      if (envelope.kind === 'ready' && !window.__xsoKeyboardIme) {
        throw new Error('Page operations are unavailable')
      }
      window.messages.push(JSON.stringify({ command, ...envelope }))
    }
    window.addEventListener('connect-test-keyboard', () => {
      if (Client.Socket) {
        Client.Socket.readyState = WebSocket.CLOSED
        Client.Socket.dispatchEvent(new Event('close'))
      }
      const socket = Object.assign(new EventTarget(), { readyState: WebSocket.CONNECTING })
      Client.Socket = socket
      queueMicrotask(() => {
        socket.readyState = WebSocket.OPEN
        socket.dispatchEvent(new Event('open'))
      })
    })
    window.addEventListener('test-host-operation', (event) => {
      Client.Socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
        sender: 'xsoverlay',
        command: 'XSOverlayKeyboardImeOperation',
        jsonData: JSON.stringify(event.detail),
      }) }))
    })
  `
  await page.route('**/apps/Shared/js/api.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: fixture,
    }),
  )
  await page.route('**/bridge-test.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script type="module">
      import '/apps/Shared/js/api.js'
      window.messages = []
      window.dispatchEvent(new Event('connect-test-keyboard'))
      await import('/xso-keyboard-ime/keyboard-ime.js')
    </script>`,
    }),
  )
  await page.goto('/bridge-test.html')
  const messages = () =>
    page.evaluate(() => window.messages.map((line) => JSON.parse(line)))
  const readyMessages = async () =>
    (await messages()).filter((message) => message.kind === 'ready')
  await expect.poll(async () => (await readyMessages()).length).toBe(1)
  const [first] = await readyMessages()
  const focusDocument = await page.evaluate(
    () => window.__xsoKeyboardIme?.focusDocument,
  )

  await page.evaluate(() => {
    window.dispatchEvent(new Event('connect-test-keyboard'))
  })
  await expect.poll(async () => (await readyMessages()).length).toBe(2)
  const [, ready] = await readyMessages()
  expect(ready).toMatchObject({ kind: 'ready', command: 'XSOverlayKeyboardImePage' })
  expect(ready.bridge).not.toBe(first.bridge)
  expect(await page.evaluate(() => window.__xsoKeyboardIme?.focusDocument)).toBe(
    focusDocument,
  )

  await page.evaluate(
    ({ current, stale }) => {
      for (const [bridge, document] of [
        [stale, 'old-document'],
        [current, 'current-document'],
      ]) {
        window.dispatchEvent(
          new CustomEvent('test-host-operation', {
            detail: { bridge, kind: 'bind', body: { document, generation: 1 } },
          }),
        )
      }
    },
    { current: ready.bridge, stale: first.bridge },
  )
  const bound = (await messages()).filter((message) => message.kind === 'bound')
  expect(bound).toEqual([
    {
      command: 'XSOverlayKeyboardImePage',
      bridge: ready.bridge,
      kind: 'bound',
      body: 'current-document',
    },
  ])

  await page.evaluate((bridge) => {
    window.dispatchEvent(new CustomEvent('test-host-operation', {
      detail: { bridge, kind: 'preeditPlacement', body: 'AboveComposer' },
    }))
  }, ready.bridge)
  await expect(page.locator('html')).toHaveClass('ime-preedit-above-composer')

  await page.evaluate(() => {
    window.__xsoKeyboardImeHost!.postMessage({
      kind: 'chatbox', body: { revision: 1, active: true, text: '', submitting: false },
    })
    window.__xsoKeyboardImeHost!.postMessage({
      kind: 'nativeDone',
      body: { id: '4', result: 'observed' },
    })
  })
  const [preview, native] = (await messages()).slice(-2)
  expect(preview).toMatchObject({
    kind: 'chatbox',
    bridge: ready.bridge,
    body: { active: true },
  })
  expect(native).toMatchObject({
    kind: 'nativeDone',
    bridge: ready.bridge,
    body: { id: '4', result: 'observed' },
  })
})
