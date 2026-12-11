import { findComposer, hasComposerFocus } from './composer-focus'
import type { ComposerFocusClear } from './composer-submit'
import type { FocusCancellationTrace, FocusIdentity } from './native-bridge'
import { reportFocus, useFocusIdentity } from './native-bridge'

export interface FocusUpdate extends FocusIdentity {
  kind: string
  restored?: boolean
}

/** Admission follows page-event arrival (ADR 0060); native browser input stays untouched. */
export function installComposerAdmission(
  clear: (outcome: ComposerFocusClear, recover: (composer: HTMLInputElement) => boolean) => void,
  beginEditing: () => void,
  cancelNativeKey: (reason: FocusCancellationTrace['cancelReason']) => void,
  focusHeld: () => void,
  abandonSubmit: (newEdit: boolean) => void,
) {
  // Keyboard pages may use a non-secure local origin, where randomUUID is unavailable.
  const focusDocument = Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (value) => value.toString(16).padStart(2, '0'),
  ).join('')
  let generation = 0
  let documentId: string | null = null
  let revision = 0
  let sequence = 0
  let request = 0
  let phase: 'closed' | 'cleared' | 'open' | 'pending' | 'held' = 'closed'
  let tab: FocusIdentity | null = null
  let recovery: HTMLInputElement | null = null

  function identity(): FocusIdentity {
    return { document: documentId!, revision, request }
  }
  function bindFocus(
    id: string,
    nextGeneration: number,
    expectedDocument: string,
  ): boolean {
    if (expectedDocument !== focusDocument || nextGeneration <= generation) return false
    generation = nextGeneration
    documentId = id
    revision = 0
    request = 0
    phase = 'closed'
    tab = null
    recovery = null
    useFocusIdentity(() => (phase === 'held' ? identity() : null))
    return true
  }
  function applyFocus(update: FocusUpdate): void {
    if (update.document !== documentId || update.revision < revision) return
    if (update.kind === 'clear' || update.kind === 'submit-cleared') {
      if (update.revision === revision) {
        if (phase === 'cleared') reportFocus('cleared', identity())
        return
      }
      revision = update.revision
      request = 0
      phase = 'cleared'
      tab = null
      recovery = null
      const captured = identity()
      const outcome = update.kind === 'clear' ? 'revoked' : update.restored ? 'submit-ready' : 'submit-failed'
      clear(outcome, recoverFocus)
      if (
        phase === 'cleared' &&
        captured.document === documentId &&
        captured.revision === revision
      ) {
        reportFocus('cleared', captured)
      }
    } else if (update.revision === revision) {
      if (update.kind === 'open' && phase === 'cleared') {
        phase = 'open'
        if (recovery != null) requestFocus('recover-submit')
      }
      else if (
        update.kind === 'held' &&
        phase === 'pending' &&
        update.request === request
      ) {
        phase = 'held'
        const composer = recovery
        recovery = null
        focusHeld()
        if (composer != null && composer === findComposer()) composer.focus()
        // A success sent before the host got this request may arrive after the optimistic edit.
        beginEditing()
      }
    }
  }
  function unbindFocus(expected: string): void {
    if (documentId !== expected) return
    phase = 'closed'
    documentId = null
    tab = null
    recovery = null
    clear('revoked', recoverFocus)
  }
  function requestFocus(kind: 'request' | 'recover-submit' = 'request'): void {
    if (phase !== 'open' || documentId == null) return
    request = ++sequence
    phase = 'pending'
    beginEditing()
    if (!reportFocus(kind, identity())) {
      phase = 'closed'
      recovery = null
    }
  }
  function recoverFocus(composer: HTMLInputElement): boolean {
    if (composer !== findComposer() || document.hidden || (phase !== 'cleared' && phase !== 'open')) return false
    recovery = composer
    requestFocus('recover-submit')
    return recovery != null
  }
  function cancel(trace: FocusCancellationTrace): void {
    recovery = null
    if (phase !== 'pending' && phase !== 'held') return
    const captured = identity()
    phase = 'closed'
    tab = null
    reportFocus('cancel-focus', captured, 0, trace)
    cancelNativeKey(trace.cancelReason)
  }
  function pageAction(newEdit = false): void {
    abandonSubmit(newEdit)
    if (recovery != null)
      cancel({ cancelReason: 'new-page-action', pageEventUnixMs: Date.now() })
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isTrusted) return
      const newEdit = event.isPrimary && event.button === 0 && event.target === findComposer()
      pageAction(newEdit)
      if (newEdit) requestFocus()
    },
    true,
  )
  document.addEventListener('focusin', (event) => {
    if (event.target !== findComposer()) pageAction()
  }, true)
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.isTrusted || event.key !== 'Tab' || event.repeat) return
      pageAction()
      tab = phase === 'open' ? identity() : null
    },
    true,
  )
  document.addEventListener(
    'keyup',
    (event) => {
      if (!event.isTrusted || event.key !== 'Tab') return
      const down = tab
      tab = null
      if (
        down?.document === documentId &&
        down?.revision === revision &&
        event.target === findComposer() &&
        hasComposerFocus()
      ) {
        requestFocus()
      }
    },
    true,
  )
  document.addEventListener(
    'focusout',
    (event) => {
      if (phase !== 'pending' && phase !== 'held') return
      const captured = identity()
      const pageEventUnixMs = Date.now()
      const related = event.relatedTarget
      let nextFocus: FocusCancellationTrace['nextFocus'] = 'none'
      if (related instanceof Element)
        nextFocus = related.closest('.key') == null ? 'other-element' : 'keyboard-key'
      queueMicrotask(() => {
        if (
          captured.document === documentId &&
          captured.revision === revision &&
          captured.request === request &&
          !hasComposerFocus()
        ) {
          cancel({ cancelReason: 'focusout', pageEventUnixMs, nextFocus })
        }
      })
    },
    true,
  )
  window.addEventListener('blur', () => {
    abandonSubmit(false)
    cancel({ cancelReason: 'window-blur', pageEventUnixMs: Date.now() })
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return
    abandonSubmit(false)
    cancel({ cancelReason: 'document-hidden', pageEventUnixMs: Date.now() })
  })

  function ownsFocus(expected: FocusIdentity): boolean {
    return (
      phase === 'held' &&
      documentId === expected.document &&
      revision === expected.revision &&
      request === expected.request
    )
  }
  return { focusDocument, bindFocus, applyFocus, unbindFocus, ownsFocus, recoverFocus }
}
