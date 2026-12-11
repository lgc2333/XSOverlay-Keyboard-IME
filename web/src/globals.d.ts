import type { nativeKeyOperations } from './native-key-operation'
import type { insertText } from './composer'
import type { ComposerStateView, CompositionView, PreeditPlacement, SwitchIconView } from './ime-view'
import type { ReturnSound } from './return-feedback'
import type { installComposerAdmission } from './composer-admission'
import type { SubmitDestination } from './composer-submit'
import type { PageMessage } from './native-bridge'

declare global {
  interface Window {
    /** Sends keyboard page messages through the CEF bridge. */
    __xsoKeyboardImeHost?: KeyboardImeHost
    /** The operations exposed to the CEF bridge. */
    __xsoKeyboardIme?: KeyboardPageApi
  }
}

interface KeyboardImeHost {
  postMessage: (message: PageMessage) => boolean
}

interface KeyboardPageApi
  extends
    ReturnType<typeof installComposerAdmission>,
    ReturnType<typeof nativeKeyOperations> {
  refreshChatbox: (revision: number, success?: boolean, error?: string | null) => void
  awaitsSubmit: (destination: SubmitDestination) => boolean
  completeSubmit: (destination: SubmitDestination, success: boolean, reason?: string) => void
  setKeyboardFormat: (format: string | null) => void
  setPreeditPlacement: (placement: PreeditPlacement) => void
  resolveReturn: (id: number, taken: boolean) => void
  playReturnSound: (view: ReturnSound) => void
  insertText: typeof insertText
  showComposition: (view: CompositionView) => void
  showSwitchIcon: (view: SwitchIconView | null) => void
  showComposerState: (view: ComposerStateView) => void
}

export {}
