export interface FocusIdentity {
  document: string
  revision: number
  request: number
}

export interface FocusCancellationTrace {
  cancelReason: 'focusout' | 'window-blur' | 'document-hidden' | 'new-page-action'
  pageEventUnixMs: number
  nextFocus?: 'keyboard-key' | 'other-element' | 'none'
}

export type NativeKeyResult =
  | 'observed'
  | FocusCancellationTrace['cancelReason']
  | 'timeout-no-event'
  | 'timeout-different-key'
  | 'timeout-different-edge'
  | 'page-hidden'
  | 'host-cancelled'

export interface CandidateAreaBounds {
  left: number
  top: number
  right: number
  bottom: number
  scrollX: number
  scrollY: number
}

interface PageMessageBodies {
  focus: FocusIdentity & { kind: string; index: number; chatbox?: boolean } & Partial<FocusCancellationTrace>
  chatbox: { revision: number; active: boolean; text: string; submitting: boolean }
  'return-feedback': { numpad: boolean; x: number; y: number }
  'candidate-area': CandidateAreaBounds | null
  nativeDone: { id: string; result: NativeKeyResult }
}

export type PageMessage = {
  [Kind in keyof PageMessageBodies]: { kind: Kind; body: PageMessageBodies[Kind] }
}[keyof PageMessageBodies]

let focusIdentity: (() => FocusIdentity | null) | null = null

export function useFocusIdentity(provider: () => FocusIdentity | null): void {
  focusIdentity = provider
}

export function reportFocus(
  kind: string,
  identity: FocusIdentity,
  index = 0,
  trace?: FocusCancellationTrace,
): boolean {
  return post({ kind: 'focus', body: { kind, ...identity, index, ...trace } })
}

function focusedAction(kind: string, index = 0): boolean {
  const identity = focusIdentity?.()
  return identity != null && reportFocus(kind, identity, index)
}

export function reportChatbox(state: PageMessageBodies['chatbox']): boolean {
  return post({ kind: 'chatbox', body: state })
}

export function requestReturn(id: number): boolean {
  return focusedAction('return', id)
}

export function requestSubmit(chatbox: boolean): boolean {
  const identity = focusIdentity?.()
  return identity != null && post({ kind: 'focus', body: { kind: 'submit', ...identity, index: 0, chatbox } })
}

export function requestReturnFeedback(numpad: boolean, x: number, y: number): boolean {
  return post({ kind: 'return-feedback', body: { numpad, x, y } })
}

export function reportCandidateArea(bounds: CandidateAreaBounds | null): boolean {
  return post({ kind: 'candidate-area', body: bounds })
}

export function reportNativeKey(id: string, result: NativeKeyResult): void {
  post({ kind: 'nativeDone', body: { id, result } })
}

/** Press the IME's own mode button (ADR 0028). */
export function requestSwitch(): boolean {
  return focusedAction('switch')
}

/** Cancel the composition whose target text was lost (ADR 0027). */
export function requestCancel(): boolean {
  return focusedAction('cancel-composition')
}

export function requestProfile(index: number): boolean {
  return focusedAction('profile', index)
}

/**
 * Asks the plugin to press the digit the bar drew on a candidate, which is the only
 * way a candidate can be picked: the IME decides what that key does.
 */
export function requestCandidate(index: number): boolean {
  return focusedAction('candidate', index)
}

function post(message: PageMessage): boolean {
  return window.__xsoKeyboardImeHost?.postMessage(message) ?? false
}
