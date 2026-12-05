import { ApiObject, Client, Send } from '/apps/Shared/js/api.js'
import type { FocusUpdate } from './composer-admission'
import type { ComposerStateView, CompositionView, SwitchIconView } from './ime-view'
import type { CandidateAreaBounds } from './native-bridge'
import { installKeyboardIme } from './keyboard-ime'

interface HostMessage {
  sender: string
  command: string
  jsonData: string
}

interface OperationBodies {
  bind: { document: string; generation: number }
  unbind: string
  focus: FocusUpdate
  composition: CompositionView
  switchIcon: SwitchIconView | null
  composerState: ComposerStateView
  insert: { id: number; text: string }
  return: { id: number; taken: boolean }
  armNativeKey: { id: string; key: number; up: boolean }
  finishNativeKey: string
  cancelNativeKey: null
  chatbox: { revision: number; success: boolean; error: string | null }
}

type HostOperation = {
  [Kind in keyof OperationBodies]: {
    bridge: string
    kind: Kind
    body: OperationBodies[Kind]
  }
}[keyof OperationBodies]

interface LayoutKey {
  keycode?: string
  audio?: string
}

interface KeyboardLayout {
  keyboardFormat?: string
  mainKeys?: LayoutKey[][]
  numpadKeys?: LayoutKey[][]
}

const toHost = 'XSOverlayKeyboardImePage'
const fromHost = 'XSOverlayKeyboardImeOperation'
let bridge: string | undefined
let layout: KeyboardLayout | undefined
let settings:
  { KeyboardTypingSounds?: boolean; KeyboardSoundpackIndex?: number } | undefined
let configuration: { soundPacks?: string[] } | undefined
let candidateArea: CandidateAreaBounds | null = null

function report(kind: string, body: unknown): void {
  Send(toHost, JSON.stringify({ bridge, kind, body }), null)
}

function receive(event: MessageEvent<string>): void {
  const message: HostMessage = JSON.parse(event.data)
  if (message.sender !== 'xsoverlay') return
  if (message.command === 'UpdateKeyboardLayout') {
    const nextLayout: KeyboardLayout = JSON.parse(message.jsonData)
    layout = nextLayout
    window.__xsoKeyboardIme?.setKeyboardFormat(nextLayout.keyboardFormat ?? null)
    return
  }
  if (message.command === 'UpdateSettings') settings = JSON.parse(message.jsonData)
  if (message.command === 'UpdateKeyboardConfiguration')
    configuration = JSON.parse(message.jsonData)
  if (message.command !== fromHost) return
  const operation: HostOperation = JSON.parse(message.jsonData)
  if (operation.bridge !== bridge) return
  const api = window.__xsoKeyboardIme
  if (api == null) return
  const { body, kind } = operation
  switch (kind) {
    case 'bind':
      if (api.bindFocus(body.document, body.generation, api.focusDocument)) {
        report('bound', body.document)
        report('candidate-area', candidateArea)
      }
      break
    case 'unbind':
      api.unbindFocus(body)
      break
    case 'focus':
      api.applyFocus(body)
      break
    case 'composition':
      api.showComposition(body)
      break
    case 'switchIcon':
      api.showSwitchIcon(body)
      break
    case 'composerState':
      api.showComposerState(body)
      break
    case 'insert':
      report('inserted', { id: body.id, ok: api.insertText(body.text) === 'inserted' })
      break
    case 'return':
      api.resolveReturn(body.id, body.taken)
      break
    case 'armNativeKey':
      report('nativeArmed', {
        id: body.id,
        ok: api.armNativeKey(body.id, body.key, body.up) === 'armed',
      })
      break
    case 'finishNativeKey':
      api.finishNativeKey(body)
      break
    case 'cancelNativeKey':
      api.cancelNativeKey()
      break
    case 'chatbox':
      api.refreshChatbox(body.revision, body.success, body.error)
      break
  }
}

function playReturnFeedback({
  numpad,
  x,
  y,
}: {
  numpad: boolean
  x: number
  y: number
}): void {
  if (!settings?.KeyboardTypingSounds || !Number.isFinite(x) || !Number.isFinite(y))
    return
  const packs = configuration?.soundPacks ?? []
  const soundPack = packs[Number(settings.KeyboardSoundpackIndex ?? 0)] ?? packs[0]
  if (!soundPack) return
  const rows = numpad ? layout?.numpadKeys : layout?.mainKeys
  const key = rows?.flat().find((entry) => entry?.keycode === 'RETURN')
  window.__xsoKeyboardIme?.playReturnSound({
    soundPack,
    audio: key?.audio ?? (numpad ? 'tap' : 'enter'),
    enabled: true,
    point: { x, y },
  })
}

function connected(socket: WebSocket): void {
  if (socket !== Client.Socket || socket.readyState !== WebSocket.OPEN) return
  bridge = crypto.randomUUID()
  window.__xsoKeyboardImeHost = {
    postMessage({ kind, body }) {
      if (socket !== Client.Socket || socket.readyState !== WebSocket.OPEN) return false
      if (kind === 'candidate-area') {
        candidateArea = body
      } else if (kind === 'return-feedback') {
        playReturnFeedback(body)
        return true
      }
      report(kind, body)
      return true
    },
  }
  installKeyboardIme()
  window.__xsoKeyboardIme?.setKeyboardFormat(layout?.keyboardFormat ?? null)
  report('ready', null)
}

function observe(socket: WebSocket | null): void {
  if (socket == null || ApiObject.sender !== 'systemui_keyboard') return
  socket.addEventListener('message', (event) => {
    if (socket === Client.Socket) receive(event)
  })
  socket.addEventListener(
    'close',
    () => {
      if (socket !== Client.Socket) return
      window.__xsoKeyboardImeHost = undefined
      window.__xsoKeyboardIme?.cancelNativeKey()
    },
    { once: true },
  )
  if (socket.readyState === WebSocket.OPEN) connected(socket)
  else socket.addEventListener('open', () => connected(socket), { once: true })
}

function start(): void {
  // The vendor's reconnect path replaces Client.Socket without emitting an event.
  let socket = Client.Socket
  Object.defineProperty(Client, 'Socket', {
    configurable: true,
    enumerable: true,
    get: () => socket,
    set: (value: WebSocket | null) => {
      if (socket === value) return
      socket = value
      observe(value)
    },
  })
  observe(socket)
}

if (document.readyState === 'loading' || Client.Socket == null) {
  window.addEventListener('DOMContentLoaded', start, { once: true })
} else {
  start()
}
