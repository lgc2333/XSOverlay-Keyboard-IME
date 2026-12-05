import { hasComposerFocus } from './composer-focus'
import { requestSubmit } from './native-bridge'

const SendButtonId = 'keyboard-voice-send'

interface DeferredComposerSubmit {
  replay: () => void
  button?: HTMLElement
  onFailure?: () => void
}

export type DeferComposerSubmit = (submission: DeferredComposerSubmit) => boolean

/** Defers the page's own send action until the host has restored its old target. */
export function installComposerSubmit(showFailure: (active: boolean) => void) {
  let pending: DeferredComposerSubmit | null = null
  let replaying = false

  const defer: DeferComposerSubmit = (submission) => {
    if (pending != null || !hasComposerFocus()) return false
    pending = submission
    if (requestSubmit()) return true
    pending = null
    return false
  }

  function buttonFrom(event: Event): HTMLElement | null {
    const target = event.target
    return target instanceof Element
      ? target.closest<HTMLElement>(`#${SendButtonId}`)
      : null
  }

  function intercept(event: Event): void {
    if (replaying) return
    const button = buttonFrom(event)
    if (button == null) return
    if (
      event.type === 'pointerdown' &&
      event instanceof PointerEvent &&
      event.button !== 0
    ) {
      return
    }
    if (pending != null) {
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    if (!hasComposerFocus()) return
    const replay =
      event.type === 'pointerdown' && event instanceof PointerEvent
        ? () => {
            button.dispatchEvent(
              new PointerEvent('pointerdown', {
                bubbles: true,
                cancelable: true,
                button: event.button,
                buttons: event.buttons,
                clientX: event.clientX,
                clientY: event.clientY,
                pointerId: event.pointerId,
                pointerType: event.pointerType,
              }),
            )
          }
        : () => button.click()
    if (!defer({ replay, button })) {
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  document.addEventListener('pointerdown', intercept, true)
  document.addEventListener('click', intercept, true)
  document.addEventListener('input', () => showFailure(false), true)

  return {
    defer,
    clear(restored: boolean): void {
      const queued = pending
      pending = null
      if (queued == null) return
      if (!restored || (queued.button != null && !queued.button.isConnected)) {
        showFailure(true)
        queued.onFailure?.()
        return
      }
      showFailure(false)
      replaying = true
      try {
        queued.replay()
      } finally {
        replaying = false
      }
    },
  }
}
