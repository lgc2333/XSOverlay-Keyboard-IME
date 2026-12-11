import { findComposer, hasComposerFocus } from './composer-focus'
import { requestSubmit } from './native-bridge'

const SendButtonId = 'keyboard-voice-send'

interface DeferredComposerSubmit {
  replay: () => void
  button?: HTMLElement
  onFailure?: () => void
}

export type DeferComposerSubmit = (submission: DeferredComposerSubmit) => boolean
export type ComposerFocusClear = 'revoked' | 'submit-ready' | 'submit-failed'
export type SubmitDestination = 'keyboard' | 'chatbox'
export type ReplayNativeSubmit = (replay: () => void) => SubmitDestination | null

/** Defers the page's own send action until the host has restored its old target. */
export function installComposerSubmit(
  showFailure: (active: boolean) => void,
  replayNativeSubmit: ReplayNativeSubmit,
  keyboardSubmitPending: () => boolean,
) {
  let pending: (DeferredComposerSubmit & { composer: HTMLInputElement }) | null = null
  let awaitingResult: SubmitDestination | null = null
  let requiresFocus = false
  let replaying = false

  function block(event: Event): boolean {
    if (!pending && !requiresFocus && !keyboardSubmitPending()) return false
    event.preventDefault()
    event.stopImmediatePropagation()
    return true
  }

  const defer: DeferComposerSubmit = (submission) => {
    const composer = findComposer()
    if (composer == null || !hasComposerFocus()) return false
    if (pending != null || requiresFocus || keyboardSubmitPending()) return true
    pending = { ...submission, composer }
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
    if (block(event)) return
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
  document.addEventListener('input', (event) => {
    if (event.target === findComposer()) showFailure(false)
  }, true)
  document.addEventListener('focusout', (event) => {
    if (event.target === pending?.composer) pending = null
  }, true)
  document.addEventListener('focusin', (event) => {
    if (event.target === findComposer() && !replaying) awaitingResult = null
  }, true)
  window.addEventListener('blur', () => { pending = null })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pending = null
  })

  return {
    defer,
    block,
    focusHeld(): void {
      requiresFocus = false
      awaitingResult = null
    },
    awaits(destination: SubmitDestination): boolean {
      return awaitingResult === destination
    },
    complete(destination: SubmitDestination): boolean {
      if (awaitingResult !== destination) return false
      awaitingResult = null
      requiresFocus = false
      showFailure(false)
      return true
    },
    clear(outcome: ComposerFocusClear): void {
      const queued = pending
      pending = null
      requiresFocus = outcome !== 'revoked'
      if (queued == null || queued.composer !== findComposer() || !hasComposerFocus()) return
      if (outcome !== 'submit-ready' || (queued.button != null && !queued.button.isConnected)) {
        showFailure(true)
        queued.onFailure?.()
        return
      }
      replaying = true
      try {
        awaitingResult = replayNativeSubmit(queued.replay)
      } finally {
        replaying = false
      }
    },
  }
}
