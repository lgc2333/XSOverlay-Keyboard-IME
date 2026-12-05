import { expect, test } from './browser-test'

test('the production bridge forwards messages again after XSOverlay replaces its socket', async ({
  page,
}) => {
  const fixture = `
    export const ApiObject = { sender: 'systemui_keyboard' }
    export const Client = { Socket: null }
    export function ReleaseKeyboardInputFocus() {}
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

test('clearing the composer releases the native keyboard owner before acknowledging the clear', async ({ page, request }) => {
  test.skip(!(await request.get('/apps/Shared/js/api.js')).ok(), 'Requires the installed XSOverlay API module.')
  await page.route('**/focus-release-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<input id="keyboard-voice-input"><button id="other">Other</button>
      <script type="module">
        import * as Api from '/apps/Shared/js/api.js'
        window.messages = []
        class TestSocket extends EventTarget {
          static OPEN = 1
          readyState = 0
          constructor() {
            super()
            queueMicrotask(() => {
              this.readyState = TestSocket.OPEN
              this.dispatchEvent(new Event('open'))
            })
          }
          send(message) { window.messages.push(message) }
        }
        window.WebSocket = TestSocket
        window.addEventListener('test-server-message', ({ detail }) => {
          Api.Client.Socket.dispatchEvent(new MessageEvent('message', {
            data: JSON.stringify({ sender: 'xsoverlay', command: detail.command, jsonData: JSON.stringify(detail.data) }),
          }))
        })
        const composer = document.getElementById('keyboard-voice-input')
        composer.addEventListener('focus', () => Api.RequestKeyboardInputFocus(composer))
        Api.Connect('keyboard')
        await import('/xso-keyboard-ime/keyboard-ime.js')
      </script>`,
  }))
  await page.goto('/focus-release-test.html')
  interface Command { command: string; jsonData?: string }
  const commands = () => page.evaluate((): Command[] => window.messages.map(line => JSON.parse(line)))
  const pluginMessages = async () => (await commands())
    .filter(message => message.command === 'XSOverlayKeyboardImePage')
    .map(message => JSON.parse(message.jsonData!))
  await expect.poll(async () => (await pluginMessages()).some(message => message.kind === 'ready')).toBe(true)
  const ready = (await pluginMessages()).find(message => message.kind === 'ready')
  const tellPage = (command: string, data: unknown) => page.evaluate(({ command, data }) => {
    window.dispatchEvent(new CustomEvent('test-server-message', { detail: { command, data } }))
  }, { command, data })
  const pluginOperation = (kind: string, body: unknown) => tellPage('XSOverlayKeyboardImeOperation', { bridge: ready.bridge, kind, body })
  const focus = (kind: string, revision: number, request = 0) => pluginOperation('focus', { document: 'composer-document', kind, revision, request })

  await tellPage('UpdateOverlayIDs', { [page.url()]: '42' })
  await pluginOperation('bind', { document: 'composer-document', generation: 1 })
  await focus('clear', 1)
  await focus('open', 1)
  await page.locator('#keyboard-voice-input').click()
  const requestOwner = (await commands()).find(message => message.command === 'RequestKeyboardInputFocus')
  expect(requestOwner).toBeDefined()
  const { focusId } = JSON.parse(requestOwner!.jsonData!)
  await tellPage('KeyboardInputFocusGranted', { focusId })
  await focus('held', 1, 1)

  await page.locator('#other').focus()
  await expect.poll(async () => (await pluginMessages()).some(message => message.body?.kind === 'cancel-focus')).toBe(true)
  expect((await commands()).some(message => message.command === 'ReleaseKeyboardInputFocus')).toBe(false)
  await focus('clear', 2)
  await focus('clear', 2)
  const sent = await commands()
  const releases = sent.filter(message => message.command === 'ReleaseKeyboardInputFocus')
  expect(releases.map(message => JSON.parse(message.jsonData!))).toEqual([{ focusId }])
  const cleared = sent.findIndex(message => {
    if (message.command !== 'XSOverlayKeyboardImePage') return false
    const envelope = JSON.parse(message.jsonData!)
    return envelope.body?.kind === 'cleared' && envelope.body.revision === 2
  })
  expect(cleared).toBeGreaterThan(sent.findIndex(message => message.command === 'ReleaseKeyboardInputFocus'))
  await expect(page.locator('#other')).toBeFocused()

  await focus('open', 2)
  const composer = page.locator('#keyboard-voice-input')
  await composer.click()
  const owners = (await commands()).filter(message => message.command === 'RequestKeyboardInputFocus')
  expect(owners).toHaveLength(2)
  expect(JSON.parse(owners[1]!.jsonData!).focusId).not.toBe(focusId)
  await tellPage('KeyboardInputFocusReleased', { focusId })
  await expect(composer).toBeFocused()
})
