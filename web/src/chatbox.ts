import { findComposer, hasComposerFocus } from './composer-focus'
import { reportChatbox } from './native-bridge'

export function isChatboxEnabled(): boolean {
  const toggle = document.getElementById('keyboard-toolbar-button-vrc')
  return toggle?.getAttribute('aria-pressed') === 'true' && !toggle.hidden
}

/** Observe native toolbar updates too: speech and clear do not emit input events. */
export function observeChatbox(
  readText: () => string,
  showOverflow: (active: boolean) => void,
  showSubmitFailure: (active: boolean, reason?: string | null) => void,
) {
  let previous = ''
  let scheduled = false
  let revision = 0
  let completed = false
  let switching = false

  function sync(): void {
    scheduled = false
    const composer = findComposer()
    const enabled = isChatboxEnabled()
    const text = readText()
    showOverflow(enabled && text.length > 144)
    const state = {
      revision,
      active: !completed && (hasComposerFocus() || switching) && enabled,
      text,
      submitting: composer?.getAttribute('aria-busy') === 'true',
    }
    const json = JSON.stringify(state)
    if (json !== previous && reportChatbox(state)) previous = json
  }

  function refresh(): void {
    if (scheduled) return
    scheduled = true
    // IME writeback clears its inline codes before inserting the committed text.
    queueMicrotask(sync)
  }

  document.addEventListener('input', refresh)
  document.addEventListener('focusin', refresh)
  document.addEventListener('focusout', refresh)
  window.addEventListener('blur', refresh)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  const observer = new MutationObserver(refresh)
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-pressed', 'aria-busy', 'placeholder', 'hidden'],
  })
  refresh()
  return {
    beginEditing: () => {
      completed = false
      refresh()
    },
    beginSwitch: () => {
      switching = true
      refresh()
    },
    endSwitch: () => {
      switching = false
      refresh()
    },
    refresh: (nextRevision?: number, success = false, error?: string | null) => {
      if (nextRevision != null) {
        if (nextRevision < revision) return
        revision = nextRevision
        previous = ''
        // Success precedes native blur. A fresh snapshot must not reopen this edit.
        if (success) completed = true
        if (success || error != null) showSubmitFailure(error != null, error)
      }
      refresh()
    },
  }
}
