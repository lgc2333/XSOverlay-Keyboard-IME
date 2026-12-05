import styles from './preedit-display.css'
import { CandidateBarId } from './candidate-bar'
import { ensurePageStyle } from './page-style'

/** One text run and an independent caret preserve shaping across caret positions. */
export function createPreeditDisplay(): {
  show: (composer: HTMLInputElement, text: string, caret: number) => void
  clear: () => void
  setAboveComposer: (above: boolean, composer: HTMLInputElement | null) => void
} {
  ensurePageStyle('keyboard-ime-preedit-style', styles)
  const tab = document.createElement('div')
  tab.id = 'keyboard-ime-preedit'
  tab.hidden = true
  tab.setAttribute('aria-hidden', 'true')
  const viewport = document.createElement('div')
  viewport.className = 'ime-preedit-viewport'
  const content = document.createElement('span')
  content.className = 'ime-preedit-content'
  const run = document.createTextNode('')
  const caret = document.createElement('span')
  caret.className = 'ime-preedit-caret'
  content.append(run, caret)
  viewport.append(content)
  tab.append(viewport)

  let position = 0
  let aboveComposer = false

  function render(composer: HTMLInputElement | null): void {
    const parent = aboveComposer
      ? composer?.closest('#keyboard-composer-wrap')
      : document.getElementById(CandidateBarId)
    if (composer == null || parent == null || run.length === 0) {
      tab.hidden = true
      return
    }
    if (tab.parentElement !== parent) parent.prepend(tab)
    tab.hidden = false
    const range = document.createRange()
    range.setStart(run, position)
    range.collapse(true)
    const origin = content.getBoundingClientRect()
    const rect = range.getBoundingClientRect()
    const scale = origin.width / content.offsetWidth || 1
    const offset = (rect.left - origin.left) / scale
    caret.style.left = `${offset}px`
    if (offset < viewport.scrollLeft) viewport.scrollLeft = offset
    else if (offset + 1 > viewport.scrollLeft + viewport.clientWidth)
      viewport.scrollLeft = offset + 1 - viewport.clientWidth
  }

  return {
    show(composer, text, caretPosition) {
      run.data = text
      position = Math.max(0, Math.min(text.length, caretPosition))
      render(composer)
    },
    clear() {
      tab.hidden = true
      run.data = ''
      viewport.scrollLeft = 0
    },
    setAboveComposer(above, composer) {
      if (aboveComposer === above) return
      aboveComposer = above
      document.documentElement.classList.toggle('ime-preedit-above-composer', above)
      render(composer)
    },
  }
}
