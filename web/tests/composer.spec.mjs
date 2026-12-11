import { expect, test } from './browser-test'

const composing = {
  preedit: 'ni', candidates: ['你'], selected: 0, composing: true,
  selectionStart: 2, selectionEnd: 2,
}
const idle = {
  preedit: '', candidates: [], selected: -1, composing: false,
  selectionStart: 0, selectionEnd: 0,
}

async function showComposition(keyboard, view) {
  keyboard.operation('composition', view)
  await keyboard.flush()
}

async function expectInsertion(keyboard, text, outcome) {
  const id = keyboard.messages('inserted').length + 1
  keyboard.operation('insert', { id, text })
  await expect.poll(() => keyboard.messages('inserted').at(-1)).toEqual({ id, outcome, ok: outcome === 'inserted' })
}

test.beforeEach(async ({ page, request, keyboard }) => {
  test.skip(!await (await request.get('/native-keyboard-available')).json(), 'Requires installed XSOverlay modules.')

  await page.evaluate(async () => {
    const prefix = '/apps/UserInterface/Default/Keyboard/js/'
    const { createKeyboardState } = await import(`${prefix}keyboard-state.js`)
    const { createKeyboardSpeechView } = await import(`${prefix}keyboard-speech-view.js`)
    document.getElementById('keyboard-composer-wrap').remove()
    const row = document.createElement('div')
    row.id = 'keyboard-toolbar-row'
    document.getElementById('keyboard-container').prepend(row)
    const style = document.createElement('style')
    style.textContent = `#keyboard-container {width:700px} #keyboard-toolbar-row {display:flex;gap:10px;height:64px} .keyboard-toolbar-bubble {position:relative;display:flex;align-items:center;box-sizing:border-box;height:64px;padding:8px;background:var(--theme-dark)} #keyboard-composer-wrap {flex:1;min-width:0;gap:8px} #keyboard-voice-input {min-width:0;flex:1}`
    document.head.append(style)
    const view = createKeyboardSpeechView({
      state: createKeyboardState(),
      createControl: id => Object.assign(document.createElement('button'), { id, textContent: id }),
      bindPress: (button, callback) => button.addEventListener('click', callback),
      bindLocalizedTooltip: () => {},
    })
    view.render(row)
  })
  await keyboard.holdComposer()
})

test('preedit keeps the native value, selection, input events and toolbar unchanged', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('before SELECT after')
  const before = await page.evaluate(() => {
    const input = document.getElementById('keyboard-voice-input')
    input.setSelectionRange(7, 13)
    window.events = 0
    input.addEventListener('input', () => window.events++)
    return document.getElementById('keyboard-toolbar-row').getBoundingClientRect().toJSON()
  })
  for (const view of [composing, { ...composing, selectionStart: 0, selectionEnd: 0 }, idle]) {
    await showComposition(keyboard, view)
    await expect(page.locator('#keyboard-voice-input')).toHaveValue('before SELECT after')
    expect(await page.evaluate(() => {
      const input = document.getElementById('keyboard-voice-input')
      return [input.selectionStart, input.selectionEnd, window.events]
    })).toEqual([7, 13, 0])
    expect(await page.locator('#keyboard-toolbar-row').evaluate(row => row.getBoundingClientRect().toJSON())).toEqual(before)
  }
})

test('preedit sits before the candidates and keeps its width as the caret moves', async ({ page, keyboard }) => {
  const dimensions = []
  for (const selectionStart of [0, 2, 5]) {
    await showComposition(keyboard, { ...composing, preedit: 'office', selectionStart, selectionEnd: selectionStart })
    dimensions.push(await page.locator('#keyboard-ime-preedit').evaluate(tab => ({
      width: tab.getBoundingClientRect().width,
      height: tab.getBoundingClientRect().height,
      paddingLeft: getComputedStyle(tab).paddingLeft,
      paddingRight: getComputedStyle(tab).paddingRight,
      nodes: tab.querySelector('.ime-preedit-content').childNodes.length,
      beforeCandidates: tab.nextElementSibling?.classList.contains('ime-candidates-frame'),
      sameRow: tab.getBoundingClientRect().top === document.querySelector('.ime-candidate').getBoundingClientRect().top,
    })))
  }
  expect(dimensions[1]).toEqual(dimensions[0])
  expect(dimensions[2]).toEqual(dimensions[0])
  expect(dimensions[0]).toMatchObject({ height: 48, paddingLeft: '12px', paddingRight: '12px', nodes: 2, beforeCandidates: true, sameRow: true })
})

test('long preedit clips only its content and scrolls to the reported caret', async ({ page, keyboard }) => {
  await showComposition(keyboard, { ...composing, preedit: 'abcdefghijklmnop'.repeat(20), selectionStart: 320, selectionEnd: 320 })
  const end = await page.locator('#keyboard-ime-preedit').evaluate(tab => ({
    width: tab.offsetWidth, scroll: tab.firstElementChild.scrollLeft,
  }))
  expect(end.scroll).toBeGreaterThan(0)
  expect(end.width).toBeLessThanOrEqual(200)
  await expect(page.locator('.ime-candidate')).toBeVisible()
  await showComposition(keyboard, { ...composing, preedit: 'abcdefghijklmnop'.repeat(20), selectionStart: 0, selectionEnd: 0 })
  expect(await page.locator('.ime-preedit-viewport').evaluate(node => node.scrollLeft)).toBe(0)
})

test('growing preedit keeps the unchanged selected candidate in view', async ({ page, keyboard }) => {
  const view = {
    ...composing,
    candidates: Array.from({ length: 12 }, (_, index) => `候補選択 ${index + 1}`),
    selected: 10,
  }
  const selected = page.locator('.ime-candidate.ime-selected')
  const selectedFits = () => selected.evaluate(candidate => {
    const item = candidate.getBoundingClientRect()
    const viewport = candidate.parentElement.getBoundingClientRect()
    return item.left >= viewport.left - 1 && item.right <= viewport.right + 1
  })
  await showComposition(keyboard, view)
  const initialWidth = await selected.evaluate(candidate => {
    const viewport = candidate.parentElement
    const overflow = candidate.getBoundingClientRect().right - viewport.getBoundingClientRect().right
    viewport.scrollLeft += overflow + 5
    return viewport.clientWidth
  })
  await expect.poll(selectedFits).toBe(true)
  await showComposition(keyboard, { ...view, preedit: 'abcdefghijklmnop'.repeat(20) })
  expect(await selected.evaluate(candidate => candidate.parentElement.clientWidth)).toBeLessThan(initialWidth)
  await expect.poll(selectedFits).toBe(true)
})

test('a result replaces the current native selection while newer preedit remains active', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('before SELECT after')
  await page.locator('#keyboard-voice-input').evaluate(input => input.setSelectionRange(7, 13))
  keyboard.operation('composition', composing)
  await expectInsertion(keyboard, '你', 'inserted')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('before 你 after')
  await expect(page.locator('#keyboard-ime-preedit')).toBeVisible()
  await showComposition(keyboard, { ...composing, preedit: 'hao' })
  await expect(page.locator('#keyboard-ime-preedit')).toHaveText('hao')
  expect(keyboard.focusMessages('cancel-composition')).toHaveLength(0)
})

test('blur clears immediately and drops results without replay after refocus', async ({ page, keyboard }) => {
  await showComposition(keyboard, composing)
  const preedit = page.locator('#keyboard-ime-preedit')
  await expect(preedit).toBeVisible()
  await page.locator('#keyboard-voice-input').blur()
  await expect(preedit).toBeHidden()
  await expectInsertion(keyboard, '旧提交', 'focus-lost')
  await page.locator('#keyboard-voice-input').focus()
  await expect(page.locator('#keyboard-ime-preedit')).toBeHidden()
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('')
  await expectInsertion(keyboard, '当前', 'inserted')
})

test('native input reentry cannot turn an external clear into acknowledged insertion', async ({ page, keyboard }) => {
  await showComposition(keyboard, composing)
  await page.evaluate(() => {
    document.getElementById('keyboard-voice-input').addEventListener('input', event => {
      event.target.value = ''
    }, { once: true })
  })
  await expectInsertion(keyboard, '被清空', 'rejected')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('')
  await expect(page.locator('#keyboard-ime-preedit')).toBeHidden()
})

test('external caret movement cancels without restoring an old selection', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('abcdef')
  await showComposition(keyboard, composing)
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#keyboard-ime-preedit')).toBeHidden()
  expect(await page.locator('#keyboard-voice-input').evaluate(input => input.selectionStart)).toBe(5)
  await expect.poll(() => keyboard.focusMessages('cancel-composition')).toHaveLength(1)
})

test('preedit updates preserve undo through repeated native commits', async ({ page, keyboard }) => {
  await page.keyboard.type('base')
  for (const text of ['你', '好', '啊']) {
    keyboard.operation('composition', composing)
    keyboard.operation('composition', { ...composing, preedit: 'next' })
    keyboard.operation('composition', idle)
    await expectInsertion(keyboard, text, 'inserted')
  }
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('base你好啊')
  await page.keyboard.press('Control+z')
  expect(await page.locator('#keyboard-voice-input').inputValue()).not.toBe('base你好啊')
  expect(await page.locator('#keyboard-voice-input').inputValue()).not.toContain('ni')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('base你好啊')
})

test('missing or replaced composers drop results and never restore cached preedit', async ({ page, keyboard }) => {
  await showComposition(keyboard, composing)
  await page.evaluate(() => {
    const old = document.getElementById('keyboard-voice-input')
    window.removedComposer = old
    old.remove()
  })
  await expectInsertion(keyboard, 'lost', 'focus-lost')
  await page.evaluate(() => {
    const replacement = window.removedComposer.cloneNode()
    replacement.value = 'current'
    document.getElementById('keyboard-composer-wrap').prepend(replacement)
    replacement.focus()
    replacement.setSelectionRange(3, 3)
  })
  await expectInsertion(keyboard, '新', 'inserted')
  expect(await page.evaluate(() => window.removedComposer.value)).toBe('')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('cur新rent')
  await expect(page.locator('#keyboard-ime-preedit')).toBeHidden()
})

test('execCommand claiming success without an exact native value and caret is rejected', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('keep')
  await page.evaluate(() => {
    document.execCommand = () => true
  })
  await expectInsertion(keyboard, 'missing', 'rejected')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('keep')
})

test('input-handler focus loss rejects acknowledgement without restoring focus or overwriting its edit', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').fill('keep')
  await showComposition(keyboard, composing)
  await page.evaluate(() => {
    document.getElementById('keyboard-voice-input').addEventListener('input', event => {
      event.target.value = 'external'
      document.getElementById('key-F1').focus()
    }, { once: true })
  })
  await expectInsertion(keyboard, 'result', 'rejected')
  await expect(page.locator('#keyboard-voice-input')).toHaveValue('external')
  await expect(page.locator('#key-F1')).toBeFocused()
  await expect(page.locator('#keyboard-ime-preedit')).toBeHidden()
})
