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
  clear: (outcome: ComposerFocusClear) => void,
  beginEditing: () => void,
  cancelNativeKey: (reason: FocusCancellationTrace['cancelReason']) => void,
  focusHeld: () => void,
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
      const captured = identity()
      const outcome = update.kind === 'clear' ? 'revoked' : update.restored ? 'submit-ready' : 'submit-failed'
      clear(outcome)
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
      }
      else if (
        update.kind === 'held' &&
        phase === 'pending' &&
        update.request === request
      ) {
        phase = 'held'
        focusHeld()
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
    clear('revoked')
  }
  function requestFocus(): void {
    if (phase !== 'open' || documentId == null) return
    request = ++sequence
    phase = 'pending'
    beginEditing()
    if (!reportFocus('request', identity())) phase = 'closed'
  }
  function cancel(trace: FocusCancellationTrace): void {
    if (phase !== 'pending' && phase !== 'held') return
    const captured = identity()
    phase = 'closed'
    tab = null
    reportFocus('cancel-focus', captured, 0, trace)
    cancelNativeKey(trace.cancelReason)
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (
        event.isTrusted &&
        event.isPrimary &&
        event.button === 0 &&
        event.target === findComposer()
      ) {
        requestFocus()
      }
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.isTrusted && event.key === 'Tab' && !event.repeat)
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
  window.addEventListener('blur', () => cancel({
    cancelReason: 'window-blur', pageEventUnixMs: Date.now(),
  }))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel({ cancelReason: 'document-hidden', pageEventUnixMs: Date.now() })
  })

  function ownsFocus(expected: FocusIdentity): boolean {
    return (
      phase === 'held' &&
      documentId === expected.document &&
      revision === expected.revision &&
      request === expected.request
    )
  }
  return { focusDocument, bindFocus, applyFocus, unbindFocus, ownsFocus }
}
