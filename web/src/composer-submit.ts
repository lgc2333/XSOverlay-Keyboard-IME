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
type RecoverFocus = (composer: HTMLInputElement) => boolean

/** Defers the page's own send action until the host has restored its old target. */
export function installComposerSubmit(
  showFailure: (active: boolean, reason?: string) => void,
  replayNativeSubmit: ReplayNativeSubmit,
  keyboardSubmitPending: () => boolean,
  endEditing: () => void,
) {
  let pending: (DeferredComposerSubmit & { composer: HTMLInputElement; chatbox: boolean }) | null = null
  let awaitingResult: {
    destination: SubmitDestination
    composer: HTMLInputElement
    text: string
    recover: boolean
  } | null = null
  let requiresFocus = false
  let replaying = false

  function block(event: Event, blockPendingReceipt: boolean): boolean {
    if (!pending && !requiresFocus && !(blockPendingReceipt && keyboardSubmitPending())) return false
    event.preventDefault()
    event.stopImmediatePropagation()
    return true
  }

  const defer: DeferComposerSubmit = (submission) => {
    const composer = findComposer()
    if (composer == null || !hasComposerFocus()) return false
    if (pending != null || requiresFocus || keyboardSubmitPending()) return true
    const chatbox = isChatboxEnabled()
    pending = { ...submission, composer, chatbox }
    if (requestSubmit(chatbox)) return true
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
    if (block(event, true)) return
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
    if (event.target !== findComposer()) return
    abandon(true)
    showFailure(false)
  }, true)
  document.addEventListener('focusout', (event) => {
    if (event.target === pending?.composer) pending = null
  }, true)
  function abandon(newEdit: boolean): void {
    if (replaying) return
    pending = null
    // A focus loss cancels recovery. The native receipt still belongs to the sent draft.
    if (newEdit) awaitingResult = null
    else if (awaitingResult != null) awaitingResult.recover = false
    requiresFocus = false
  }

  function awaits(destination: SubmitDestination): boolean {
    if (awaitingResult?.destination !== destination) return false
    // XSOverlay dictation can replace the draft without dispatching an input event.
    return destination !== 'keyboard' || findComposer()?.value === awaitingResult.text
  }

  return {
    defer,
    abandon,
    blockReturn: (event: Event) => block(event, hasComposerFocus()),
    focusHeld(): void {
      requiresFocus = false
      awaitingResult = null
    },
    awaits,
    complete(destination: SubmitDestination, success: boolean, recoverFocus: RecoverFocus, reason?: string): void {
      const sent = awaitingResult
      if (sent?.destination !== destination) return
      const current = awaits(destination)
      awaitingResult = null
      if (!current) return
      showFailure(!success, reason)
      if (!success && sent.recover) requiresFocus = recoverFocus(sent.composer)
    },
    clear(outcome: ComposerFocusClear, recoverFocus: RecoverFocus): void {
      const queued = pending
      pending = null
      requiresFocus = false
      if (
        queued == null
        || outcome === 'revoked'
        || queued.composer !== findComposer()
        || !hasComposerFocus()
        || queued.chatbox !== isChatboxEnabled()
        || (queued.button != null && !queued.button.isConnected)
      ) {
        return
      }
      if (outcome === 'submit-failed') {
        // No native send occurred, so keep the virtual keyboard owner available for recovery.
        releaseComposerFocus()
        showFailure(true)
        queued.onFailure?.()
        requiresFocus = recoverFocus(queued.composer)
        return
      }
      replaying = true
      try {
        const destination = replayNativeSubmit(queued.replay)
        if (destination != null) {
          awaitingResult = { destination, composer: queued.composer, text: queued.composer.value, recover: true }
          if (destination === 'keyboard') {
            endEditing()
          } else {
            // The native ChatBox composer releases its virtual keyboard owner on success.
            releaseComposerFocus()
          }
        }
      } finally {
        replaying = false
      }
    },
  }
}
