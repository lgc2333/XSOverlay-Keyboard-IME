import { nativeKeyOperations } from './native-key-operation'
import { createCandidateBar } from './candidate-bar'
import { observeChatbox } from './chatbox'
import { createComposerNotice } from './composer-notice'
import { installComposerSubmit } from './composer-submit'
import type { ReplayNativeSubmit } from './composer-submit'
import { routeComposerReturn } from './composer-return'
import {
  clearPreedit,
  committedComposerText,
  insertText,
  keepComposerFocus,
  onCompositionCancel,
  setImeComposing,
  setPreeditPlacement,
  showPreedit,
} from './composer'
import type { ComposerStateView, CompositionView, SwitchIconView } from './ime-view'
import { requestCancel } from './native-bridge'
import { createSwitchKey } from './switch-key'
import { installComposerAdmission } from './composer-admission'
import { hasComposerFocus, releaseComposerFocus } from './composer-focus'

export function installKeyboardIme(
  releaseKeyboardInputFocus: () => void,
  replayNativeSubmit: ReplayNativeSubmit,
  keyboardSubmitPending: () => boolean,
): void {
  if (window.__xsoKeyboardIme != null) return
  const bar = createCandidateBar()
  const notice = createComposerNotice()
  const chatbox = observeChatbox(committedComposerText, notice.setOverflow, notice.setSubmitFailed)
  const switchKey = createSwitchKey(chatbox.beginSwitch)
  function endEditing(): void {
    // Blurring the DOM input does not release XSOverlay's virtual keyboard target.
    releaseKeyboardInputFocus()
    releaseComposerFocus()
  }
  const submit = installComposerSubmit(
    notice.setSubmitFailed,
    replayNativeSubmit,
    keyboardSubmitPending,
    endEditing,
  )
  const nativeOperations = nativeKeyOperations()
  const returnRouting = routeComposerReturn(submit.defer, nativeOperations.isRelayed, submit.blockReturn)
  const refreshChatbox = chatbox.refresh
  keepComposerFocus((active) => {
    if (!active) {
      setImeComposing(false)
      clearPreedit()
      bar.render(null)
    }
    switchKey.setActive(active)
    refreshChatbox()
  })
  onCompositionCancel(() => {
    bar.render(null)
    requestCancel()
  })
  const admission = installComposerAdmission((outcome, recoverFocus) => {
    nativeOperations.cancelNativeKey()
    returnRouting.cancel()
    setImeComposing(false)
    clearPreedit()
    bar.render(null)
    switchKey.setActive(false)
    submit.clear(outcome, recoverFocus)
    if (outcome === 'revoked') endEditing()
  }, chatbox.beginEditing, nativeOperations.cancelNativeKey, submit.focusHeld, submit.abandon)

  window.__xsoKeyboardIme = {
    ...admission,
    ...nativeOperations,
    refreshChatbox,
    awaitsSubmit: submit.awaits,
    completeSubmit: (destination, success, reason) =>
      submit.complete(destination, success, admission.recoverFocus, reason),
    setPreeditPlacement,
    setKeyboardFormat: switchKey.setKeyboardFormat,
    resolveReturn: returnRouting.resolve,
    playReturnSound: returnRouting.sound,
    insertText: (text: string) =>
      hasComposerFocus() ? insertText(text) : 'focus-lost',
    showComposition: (view: CompositionView) => {
      if (!hasComposerFocus()) {
        setImeComposing(false)
        clearPreedit()
        bar.render(null)
        return
      }
      setImeComposing(view.composing)
      if (view.preedit.length > 0) {
        showPreedit(view.preedit, view.selectionStart, view.selectionEnd)
      } else {
        clearPreedit()
      }

      bar.render(view)
    },
    showSwitchIcon: (view: SwitchIconView | null) => {
      switchKey.show(view)
      chatbox.endSwitch()
    },
    showComposerState: (view: ComposerStateView) => {
      bar.showState(view)
      chatbox.endSwitch()
    },
  }
}
