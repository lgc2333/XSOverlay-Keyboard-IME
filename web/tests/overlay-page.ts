import { expect } from '@playwright/test'
import type { Page, WebSocketRoute } from '@playwright/test'
import type { FocusUpdate } from '../src/composer-admission'
import type { OperationBodies } from '../src/keyboard-page-bridge'
import type { PageMessage } from '../src/native-bridge'

interface ApiMessage {
  command: string
  jsonData?: string | null
  rawData?: string | null
}

type PageMessages = { [Message in PageMessage as Message['kind']]: Message['body'] } & {
  bound: string
  nativeArmed: { id: string; ok: boolean }
  inserted: { id: number; ok: boolean; outcome: string }
}

const apiPath = '/apps/Shared/js/api.js'
const pageCommand = 'XSOverlayKeyboardImePage'
const operationCommand = 'XSOverlayKeyboardImeOperation'
const barrierCommand = 'BrowserTestBarrier'

async function openOverlayPage(page: Page, role: 'keyboard' | 'settings', html?: string) {
  const commands: ApiMessage[] = []
  let socket: WebSocketRoute | undefined
  let sentBarrier = 0
  let receivedBarrier = 0
  await page.routeWebSocket(/\?client=systemui_(keyboard|settings)$/, (connection) => {
    socket = connection
    connection.onMessage((message) => {
      const command: ApiMessage = JSON.parse(message.toString())
      if (command.command === barrierCommand) receivedBarrier = Number(command.jsonData)
      else commands.push(command)
    })
  })

  if (!(await page.request.get(apiPath)).ok()) {
    await page.route(`**${apiPath}`, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: `
        export const ApiObject = { sender: 'systemui' }
        export const Client = { Socket: null }
        export function Connect(role) {
          ApiObject.sender = 'systemui_' + role
          Client.Socket = new WebSocket('ws://' + location.host + '/?client=' + ApiObject.sender)
        }
        export function Send(command, jsonData, rawData) {
          Client.Socket.send(JSON.stringify({ command, jsonData, rawData }))
        }
        export function RequestKeyboardInputFocus() {}
        export function ReleaseKeyboardInputFocus() {}
      `,
    }))
  }

  await page.goto('/')
  if (html != null) await page.setContent(html)
  async function connect(): Promise<void> {
    await page.evaluate(async ({ apiPath, role, barrierCommand }) => {
      const api = await import(apiPath)
      api.Client.Socket?.close()
      api.Connect(role)
      const socket: WebSocket = api.Client.Socket
      socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data)
        if (message.command === barrierCommand)
          socket.send(JSON.stringify({ command: barrierCommand, jsonData: message.jsonData }))
      })
    }, { apiPath, role, barrierCommand })
  }
  await connect()

  function send(command: string, body: unknown): void {
    if (socket == null) throw new Error('The overlay page has not connected')
    socket.send(JSON.stringify({ sender: 'xsoverlay', command, jsonData: JSON.stringify(body) }))
  }

  return {
    commands,
    connect,
    send,
    async flush(): Promise<void> {
      // The socket echoes this frame after receiving earlier messages, without involving plugin code.
      const barrier = ++sentBarrier
      send(barrierCommand, barrier)
      await expect.poll(() => receivedBarrier).toBe(barrier)
    },
  }
}

export async function openSettingsPage(page: Page, html: string) {
  const overlay = await openOverlayPage(page, 'settings', html)
  await page.addScriptTag({ url: '/xso-keyboard-ime/ime-settings.js', type: 'module' })
  return overlay
}

export async function openKeyboardPage(page: Page, html?: string) {
  const inputModule = '/apps/UserInterface/Default/Keyboard/js/keyboard-input.js'
  if (!(await page.request.get(inputModule)).ok()) {
    await page.route(`**${inputModule}`, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: 'throw new Error("The XSOverlay keyboard input module is unavailable in this fixture")',
    }))
  }
  const overlay = await openOverlayPage(page, 'keyboard', html)
  await page.addScriptTag({ url: '/xso-keyboard-ime/keyboard-ime.js', type: 'module' })

  function messages<Kind extends keyof PageMessages>(kind: Kind): PageMessages[Kind][] {
    return reports().filter((entry) => entry.kind === kind).map((entry) => entry.body as PageMessages[Kind])
  }

  function reports(): { bridge: string; kind: string; body: unknown }[] {
    return overlay.commands.filter((entry) => entry.command === pageCommand).map((entry) => JSON.parse(entry.jsonData!))
  }

  function readyBridges(): string[] {
    return reports().filter((entry) => entry.kind === 'ready').map((entry) => entry.bridge)
  }

  await expect.poll(readyBridges).toHaveLength(1)
  overlay.send('UpdateKeyboardLayout', { keyboardFormat: 'ANSI' })

  function operation<Kind extends keyof OperationBodies>(kind: Kind, body: OperationBodies[Kind], bridge = readyBridges().at(-1)): void {
    overlay.send(operationCommand, { bridge, kind, body })
  }

  function focus(kind: FocusUpdate['kind'], revision: number, options: Partial<Omit<FocusUpdate, 'kind' | 'revision'>> = {}): void {
    operation('focus', { kind, revision, document: 'document-a', request: 0, ...options })
  }

  function focusMessages(kind: string) {
    return messages('focus').filter((message) => message.kind === kind)
  }

  async function bind(document = 'document-a', generation = 1): Promise<void> {
    operation('bind', { document, generation })
    await expect.poll(() => messages('bound').at(-1)).toBe(document)
  }

  async function openComposer(): Promise<void> {
    await bind()
    focus('clear', 1)
    await expect.poll(() => focusMessages('cleared').at(-1)).toMatchObject({ document: 'document-a', revision: 1 })
    focus('open', 1)
    await overlay.flush()
  }

  async function holdComposer(): Promise<void> {
    await openComposer()
    await page.locator('#keyboard-voice-input').click()
    await expect.poll(() => focusMessages('request')).toHaveLength(1)
    const { revision, request, document } = focusMessages('request')[0]!
    focus('held', revision, { request, document })
    await overlay.flush()
  }

  return { ...overlay, operation, reports, messages, focusMessages, focus, bind, openComposer, holdComposer, readyBridges }
}

export type KeyboardPage = Awaited<ReturnType<typeof openKeyboardPage>>
