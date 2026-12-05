import { installKeyboardIme } from '../src/keyboard-ime'
import { useFocusIdentity } from '../src/native-bridge'

// Fixtures without a focus handshake model the page with no desktop lease to restore.
const documentId = 'test-without-desktop-lease'
window.messages ??= []
useFocusIdentity(() => ({ document: documentId, revision: 1, request: 1 }))
window.__xsoKeyboardImeHost = {
  postMessage({ kind, body }) {
    if (kind === 'focus' && body.document === documentId) {
      if (body.kind === 'submit') return false
      const message = body.kind === 'return' ? `return-request ${body.index}` : body.kind
      window.messages.push(message)
    } else if (kind === 'nativeDone') {
      window.messages.push(`xso-keyboard-ime native ${body.id} ${body.result === 'observed' ? 'ok' : 'failed'}`)
      window.messages.push(`xso-keyboard-ime native-result ${body.id} ${body.result}`)
    } else {
      window.messages.push(`xso-keyboard-ime ${kind} ${JSON.stringify(body)}`)
    }
    return true
  },
}
installKeyboardIme(() => {})
if (location.protocol === 'http:') window.__xsoKeyboardIme?.setKeyboardFormat('ANSI')
