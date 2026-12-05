import noticeStyle from './composer-notice.css'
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
    const composer = document.getElementById('keyboard-composer-wrap')
    if (composer == null) return
    ensurePageStyle('keyboard-ime-notice-style', noticeStyle)
    if (notice.textContent !== message) notice.textContent = message
    if (notice.parentElement !== composer) composer.append(notice)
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
