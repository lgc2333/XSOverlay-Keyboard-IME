import { Client, ReleaseKeyboardInputFocus, RequestKeyboardInputFocus, Send } from '/apps/Shared/js/api.js'
import type { FocusUpdate } from './composer-admission'
import { findComposer, hasComposerFocus } from './composer-focus'
import type { ReplayNativeSubmit, SubmitDestination } from './composer-submit'
import type { ComposerStateView, CompositionView, PreeditPlacement, SwitchIconView } from './ime-view'
import type { CandidateAreaBounds } from './native-bridge'
import { installKeyboardIme } from './keyboard-ime'
import { observeOverlaySocket } from './overlay-socket'

interface HostMessage {
  sender: string
  command: string
  jsonData: string
  rawData?: string
}

export interface OperationBodies {
  bind: { document: string; generation: number }
  unbind: string
  focus: FocusUpdate
  composition: CompositionView
  switchIcon: SwitchIconView | null
  composerState: ComposerStateView
  preeditPlacement: PreeditPlacement
  insert: { id: number; text: string }
  return: { id: number; taken: boolean }
  armNativeKey: { id: string; key: number; up: boolean }
  nativeKeySubmitted: string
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
let pendingKeyboardSubmit: WebSocket | null = null

const replayNativeSubmit: ReplayNativeSubmit = (replay) => {
  const socket = Client.Socket
  if (socket == null) return null
  const send = socket.send
  let destination: SubmitDestination | null = null
  // The native composer may decline Send without writing a command to the socket.
  socket.send = (data) => {
    send.call(socket, data)
    if (typeof data !== 'string') return
    const message: HostMessage = JSON.parse(data)
    if (message.command === 'SendKeyboardText' && message.rawData) {
      pendingKeyboardSubmit = socket
      destination = 'keyboard'
    } else if (message.command === 'SendVRChatChatboxText') {
      destination = 'chatbox'
    }
  }
  try {
    replay()
    return destination
  } finally {
    socket.send = send
  }
}

function report(kind: string, body: unknown): void {
  Send(toHost, JSON.stringify({ bridge, kind, body }), null)
}

function receive(message: HostMessage): void {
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
  if (message.command === 'KeyboardTextSent') {
    window.__xsoKeyboardIme?.completeSubmit('keyboard')
    return
  }
  if (message.command === 'VRChatChatboxTextResult') {
    try {
      const result: { success?: boolean } | null =
        JSON.parse(message.jsonData ?? 'null') ?? JSON.parse(message.rawData ?? 'null')
      if (result?.success === true) window.__xsoKeyboardIme?.completeSubmit('chatbox')
    } catch {
      // A malformed native result does not confirm delivery.
    }
    return
  }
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
    case 'preeditPlacement':
      api.setPreeditPlacement(body)
      break
    case 'insert': {
      const outcome = api.insertText(body.text)
      report('inserted', { id: body.id, ok: outcome === 'inserted', outcome })
      break
    }
    case 'return':
      api.resolveReturn(body.id, body.taken)
      break
    case 'armNativeKey':
      report('nativeArmed', {
        id: body.id,
        ok: api.armNativeKey(body.id, body.key, body.up) === 'armed',
      })
      break
    case 'nativeKeySubmitted':
      api.nativeKeySubmitted(body)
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
  installKeyboardIme(
    ReleaseKeyboardInputFocus,
    replayNativeSubmit,
    () => pendingKeyboardSubmit != null && pendingKeyboardSubmit === Client.Socket,
  )
  window.__xsoKeyboardIme?.setKeyboardFormat(layout?.keyboardFormat ?? null)
  report('ready', null)
}

observeOverlaySocket('systemui_keyboard', (socket) => {
  let submitRelease: string | null = null
  socket.addEventListener('message', (event: MessageEvent<string>) => {
    if (socket !== Client.Socket) return
    const message: HostMessage = JSON.parse(event.data)
    // SendText releases the keyboard owner before reporting KeyboardTextSent. See ADR 0067.
    if (
      message.sender === 'xsoverlay' &&
      message.command === 'KeyboardInputFocusReleased' &&
      pendingKeyboardSubmit === socket &&
      JSON.parse(message.jsonData ?? 'null')?.reason === 'manual'
    ) {
      event.stopImmediatePropagation()
      submitRelease = event.data
      return
    }
    if (message.sender === 'xsoverlay' && message.command === 'KeyboardTextSent' && pendingKeyboardSubmit === socket) {
      pendingKeyboardSubmit = null
      const release = submitRelease
      submitRelease = null
      if (!window.__xsoKeyboardIme?.awaitsSubmit('keyboard')) {
        // Neither native message may end an edit that began after the send.
        event.stopImmediatePropagation()
        const composer = findComposer()
        if (release != null && composer != null && hasComposerFocus()) {
          ReleaseKeyboardInputFocus()
          RequestKeyboardInputFocus(composer)
        }
      }
      receive(message)
      if (release != null) socket.dispatchEvent(new MessageEvent('message', { data: release }))
      return
    }
    receive(message)
  }, true)
  socket.addEventListener(
    'close',
    () => {
      if (pendingKeyboardSubmit === socket) pendingKeyboardSubmit = null
      if (socket !== Client.Socket) return
      window.__xsoKeyboardImeHost = undefined
      window.__xsoKeyboardIme?.cancelNativeKey()
    },
    { once: true },
  )
  if (socket.readyState === WebSocket.OPEN) connected(socket)
  else socket.addEventListener('open', () => connected(socket), { once: true })
})
