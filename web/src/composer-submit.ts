import { isChatboxEnabled } from './chatbox'
import { findComposer, hasComposerFocus, releaseComposerFocus } from './composer-focus'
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
type RecoverFocus = (composer: HTMLInputElement) => void

/** Defers the page's own send action until the host has restored its old target. */
export function installComposerSubmit(
  showFailure: (active: boolean) => void,
  replayNativeSubmit: ReplayNativeSubmit,
  keyboardSubmitPending: () => boolean,
  endEditing: () => void,
) {
  let pending: (DeferredComposerSubmit & { composer: HTMLInputElement }) | null = null
  let awaitingResult: {
    destination: SubmitDestination
    composer: HTMLInputElement
    recover: boolean
  } | null = null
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
    if (requestSubmit(isChatboxEnabled())) return true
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
  document.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted || replaying || awaitingResult == null) return
    if (event.target === awaitingResult.composer) awaitingResult = null
    else awaitingResult.recover = false
  }, true)
  document.addEventListener('input', (event) => {
    if (event.target !== findComposer()) return
    awaitingResult = null
    showFailure(false)
  }, true)
  document.addEventListener('focusout', (event) => {
    if (event.target === pending?.composer) pending = null
  }, true)
  document.addEventListener('focusin', (event) => {
    if (!replaying && event.target !== findComposer()) abandon()
  }, true)
  function abandon(): void {
    pending = null
    // A focus loss cancels recovery. The native receipt still belongs to the sent draft.
    if (awaitingResult != null) awaitingResult.recover = false
    requiresFocus = false
  }
  window.addEventListener('blur', abandon)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) abandon()
  })

  return {
    defer,
    block,
    focusHeld(): void {
      requiresFocus = false
      awaitingResult = null
    },
    awaits(destination: SubmitDestination): boolean {
      return awaitingResult?.destination === destination
    },
    complete(destination: SubmitDestination, success: boolean, recoverFocus: RecoverFocus): void {
      const sent = awaitingResult
      if (sent?.destination !== destination) return
      awaitingResult = null
      showFailure(!success)
      if (success) requiresFocus = false
      else if (sent.recover) recoverFocus(sent.composer)
    },
    clear(outcome: ComposerFocusClear, recoverFocus: RecoverFocus): void {
      const queued = pending
      pending = null
      requiresFocus = queued != null && outcome !== 'revoked'
      if (queued == null || queued.composer !== findComposer() || !hasComposerFocus()) return
      if (outcome === 'revoked') return
      if (outcome === 'submit-failed' || (queued.button != null && !queued.button.isConnected)) {
        // No native send occurred, so keep the virtual keyboard owner available for recovery.
        releaseComposerFocus()
        showFailure(true)
        queued.onFailure?.()
        recoverFocus(queued.composer)
        return
      }
      replaying = true
      try {
        const destination = replayNativeSubmit(queued.replay)
        if (destination != null) {
          awaitingResult = { destination, composer: queued.composer, recover: true }
          endEditing()
        } else {
          recoverFocus(queued.composer)
        }
      } finally {
        replaying = false
      }
    },
  }
}
