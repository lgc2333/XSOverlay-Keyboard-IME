import noticeStyle from './composer-notice.css'
import { findComposer } from './composer-focus'
import { ensurePageStyle } from './page-style'

const LengthError = 'VRChat chatbox text must be 144 characters or fewer.'
const SubmitError = 'Send failed. Try again.'

export function createComposerNotice() {
  const notice = document.createElement('span')
  notice.id = 'keyboard-ime-notice'
  notice.setAttribute('role', 'status')
  let overflow = false
  let submitError = ''

  function render(): void {
    const message = submitError || (overflow ? LengthError : '')
    if (!message) {
      notice.remove()
      return
    }
    const input = findComposer()
    if (input == null) return
    ensurePageStyle('keyboard-ime-notice-style', noticeStyle)
    if (notice.textContent !== message) notice.textContent = message
    notice.title = message
    if (input.nextElementSibling !== notice) input.after(notice)
  }

  return {
    setOverflow(active: boolean): void {
      overflow = active
      render()
    },
    setSubmitFailed(active: boolean, reason?: string | null): void {
      submitError = active ? reason?.trim() || SubmitError : ''
      render()
    },
  }
}
