import { findComposer } from './composer-focus'
import type { FocusCancellationTrace, NativeKeyResult } from './native-bridge'
import { reportNativeKey } from './native-bridge'

// See ADR 0066. Submission and the corresponding DOM event travel on separate paths.
const NativeKeyTimeoutMs = 500

interface NativeEdge {
  token: string
  key: number
  up: boolean
  seen: boolean
  deadline?: number
  mismatch?: 'timeout-different-key' | 'timeout-different-edge'
}

/** A native edge completes after its real event and the browser default action. */
export function nativeKeyOperations() {
  let pending: NativeEdge | null = null
  const channel = new MessageChannel()
  const finish = (result: NativeKeyResult): void => {
    const operation = pending
    pending = null
    if (operation == null) return
    window.clearTimeout(operation.deadline)
    reportNativeKey(operation.token, result)
  }
  channel.port1.onmessage = (event: MessageEvent<string>) => {
    if (pending?.seen === true && pending.token === event.data) finish('observed')
  }
  const matches = (edge: NativeEdge, event: KeyboardEvent): boolean =>
    edge.up === (event.type === 'keyup') &&
    browserVirtualKey(event.keyCode) === browserVirtualKey(edge.key)

  const isRelayed = (event: KeyboardEvent): boolean => {
    return pending != null && event.isTrusted && event.target === findComposer() && matches(pending, event)
  }
  const observe = (event: KeyboardEvent): void => {
    if (!event.isTrusted || pending == null || pending.seen || event.target !== findComposer()) return
    if (!matches(pending, event)) {
      pending.mismatch = pending.up === (event.type === 'keyup')
        ? 'timeout-different-key'
        : 'timeout-different-edge'
      return
    }
    pending.seen = true
    channel.port2.postMessage(pending.token)
  }
  document.addEventListener('keydown', observe, true)
  document.addEventListener('keyup', observe, true)
  window.addEventListener('pagehide', () => finish('page-hidden'))
  window.addEventListener('blur', () => finish('window-blur'))
  return {
    isRelayed,
    armNativeKey(token: string, key: number, up: boolean): string {
      if (pending != null) return 'busy'
      pending = { token, key, up, seen: false }
      return 'armed'
    },
    nativeKeySubmitted(token: string): void {
      const operation = pending
      if (operation == null || operation.token !== token || operation.seen || operation.deadline != null)
        return
      operation.deadline = window.setTimeout(() => {
        if (pending === operation && !operation.seen)
          finish(operation.mismatch ?? 'timeout-no-event')
      }, NativeKeyTimeoutMs)
    },
    cancelNativeKey(reason: FocusCancellationTrace['cancelReason'] | 'host-cancelled' = 'host-cancelled'): void {
      finish(reason)
    },
  }
}

/** CEF receives a Windows virtual-key code. DOM key text depends on the layout. */
function browserVirtualKey(key: number): number {
  // Chromium can report either the generic or sided modifier code.
  if (key >= 0xa0 && key <= 0xa5) return 0x10 + ((key - 0xa0) >> 1)
  return key
}
