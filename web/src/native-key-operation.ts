import { reportNativeKey } from './native-bridge'

/** A native edge completes after its real event and the browser default action. */
export function nativeKeyOperations() {
  let pending: { token: string; key: number; up: boolean; seen: boolean } | null = null
  const channel = new MessageChannel()
  const finish = (success: boolean): void => {
    const operation = pending
    pending = null
    if (operation != null) reportNativeKey(operation.token, success)
  }
  channel.port1.onmessage = (event: MessageEvent<string>) => {
    if (pending?.token === event.data) finish(pending.seen)
  }
  const isRelayed = (event: KeyboardEvent): boolean => {
    if (pending == null || !event.isTrusted || pending.up !== (event.type === 'keyup'))
      return false
    return browserVirtualKey(event.keyCode) === browserVirtualKey(pending.key)
  }
  const observe = (event: KeyboardEvent): void => {
    if (pending == null || !isRelayed(event)) return
    pending.seen = true
    channel.port2.postMessage(pending.token)
  }
  document.addEventListener('keydown', observe, true)
  document.addEventListener('keyup', observe, true)
  window.addEventListener('pagehide', () => finish(false))
  window.addEventListener('blur', () => finish(false))
  return {
    isRelayed,
    armNativeKey(token: string, key: number, up: boolean): string {
      if (pending != null) return 'busy'
      pending = { token, key, up, seen: false }
      return 'armed'
    },
    finishNativeKey(token: string): void {
      if (pending?.token === token) channel.port2.postMessage(token)
    },
    cancelNativeKey(): void {
      finish(false)
    },
  }
}

/** CEF receives a Windows virtual-key code. DOM key text depends on the layout. */
function browserVirtualKey(key: number): number {
  // Chromium can report either the generic or sided modifier code.
  if (key >= 0xa0 && key <= 0xa5) return 0x10 + ((key - 0xa0) >> 1)
  return key
}
