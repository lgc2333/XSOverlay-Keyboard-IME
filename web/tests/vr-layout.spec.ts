import { expect, test } from './browser-test'

test('physical JIS hides the switch and restores space through layout rebuilds', async ({ page, keyboard }) => {
  const original = await page.locator('#bottom').evaluate(row => row.outerHTML)
  await page.locator('#keyboard-voice-input').focus()
  keyboard.send('UpdateKeyboardLayout', {})
  keyboard.operation('composerState', { active: true, ime: '中文输入法', profiles: [], activeProfile: -1 })
  keyboard.operation('switchIcon', { kind: 'glyph', enabled: true, tooltip: '', glyph: '中', font: 'sans-serif' })
  await expect(page.getByText('中文输入法')).toBeVisible()
  await expect(page.locator('.ime-switch-key')).toHaveCount(0)
  await expect(page.locator('#key-SPACE')).toHaveCSS('width', '320px')
  for (const format of ['JIS', 'ANSI', 'ISO', 'JIS', 'ISO', 'ANSI', 'JIS']) {
    keyboard.operation('composerState', { active: true, ime: format === 'JIS' ? '中文输入法' : '日本語 IME', profiles: [], activeProfile: -1 })
    keyboard.send('UpdateKeyboardLayout', { keyboardFormat: format })
    await expect(page.locator('.ime-switch-key')).toHaveCount(format === 'JIS' ? 0 : 1)
    await expect(page.locator('#key-SPACE')).toHaveCSS('width', format === 'JIS' ? '320px' : '252px')
    await page.evaluate(original => {
      const template = document.createElement('template')
      template.innerHTML = original
      document.getElementById('bottom')!.replaceWith(template.content)
    }, original)
    await expect(page.locator('.ime-switch-key')).toHaveCount(format === 'JIS' ? 0 : 1)
    await expect(page.locator('#key-SPACE')).toHaveCSS('width', format === 'JIS' ? '320px' : '252px')
  }
})

test('the switch shares space without moving either Ctrl, including animation and rebuild', async ({
  page, keyboard,
}) => {
  const original = await page.locator('#bottom').evaluate((row) => row.outerHTML)
  await keyboard.holdComposer()
  const baseline = await page.locator('#bottom').evaluate((row) => ({
    width: row.getBoundingClientRect().width,
    positions: [...row.querySelectorAll('[id$="CONTROL"]')].map(
      (key) => key.getBoundingClientRect().x,
    ),
  }))
  keyboard.operation('switchIcon', { kind: 'image', enabled: true, tooltip: '', tint: false, width: 1, height: 1, rgba: '/wAA/w==' })
  const key = page.locator('.ime-switch-key')
  await expect(key).toBeVisible()
  const geometry = await page.locator('#bottom').evaluate(async (row) => {
    const samples = []
    for (let index = 0; index < 25; index++) {
      await new Promise(requestAnimationFrame)
      samples.push({
        width: row.getBoundingClientRect().width,
        positions: [...row.querySelectorAll('[id$="CONTROL"]')].map(
          (key) => key.getBoundingClientRect().x,
        ),
      })
    }
    const button = row.querySelector('.ime-switch-key')!
    const alt = row.querySelector('#key-LALT')!
    return {
      samples,
      previous: button.previousElementSibling?.id,
      width: button.getBoundingClientRect().width,
      gap: button.getBoundingClientRect().left - alt.getBoundingClientRect().right,
    }
  })
  expect(geometry.previous).toBe('key-LALT')
  expect(geometry.width).toBe(64)
  expect(geometry.gap).toBe(4)
  for (const sample of geometry.samples) expect(sample).toEqual(baseline)
  await key.click()
  await expect.poll(() => keyboard.focusMessages('switch')).toHaveLength(1)
  await page.evaluate((original) => {
    const template = document.createElement('template')
    template.innerHTML = original
    document.getElementById('bottom')!.replaceWith(template.content)
  }, original)
  await expect(key).toHaveCount(1)
  expect(
    await page
      .locator('#bottom')
      .evaluate((row) => ({
        width: row.getBoundingClientRect().width,
        positions: [...row.querySelectorAll('[id$="CONTROL"]')].map(
          (key) => key.getBoundingClientRect().x,
        ),
      })),
  ).toEqual(baseline)
  keyboard.operation('switchIcon', null)
  await expect(page.locator('#key-SPACE')).toHaveCSS('width', '320px')
  await expect(key).toHaveCount(0)
})

test('a mode glyph uses its system font and keeps the same key geometry', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').focus()
  keyboard.operation('switchIcon', {
    kind: 'glyph', enabled: true, tooltip: '中文模式', glyph: '\uE982', font: 'Segoe Fluent Icons',
  })
  const key = page.locator('.ime-switch-key')
  await expect(key).toBeVisible()
  await expect(key.locator('.ime-mode-glyph')).toHaveText('\uE982')
  await expect(key.locator('.ime-mode-glyph')).toHaveCSS('font-family', '"Segoe Fluent Icons"')
  await expect(key).toHaveAttribute('title', '中文模式')
  await expect(page.locator('#key-SPACE')).toHaveCSS('width', '252px')
})

test('a disabled placeholder stays visible and every press is inert', async ({ page, keyboard }) => {
  const sounds: string[] = []
  page.on('request', request => { if (request.url().includes('/keyboard-sounds/')) sounds.push(request.url()) })
  await keyboard.holdComposer()
  await page.evaluate(() => {
    Object.defineProperty(performance, 'getEntriesByType', { value: () => [{ name: `${location.origin}/keyboard-sounds/test/tap.ogg` }] })
  })
  keyboard.operation('switchIcon', { kind: 'placeholder', enabled: false, tooltip: '' })
  const key = page.locator('.ime-switch-key')
  await expect(key).toBeVisible()
  await expect(key).toHaveAttribute('aria-disabled', 'true')
  await expect(key).toHaveText('中/英')
  const staticColor = await key.evaluate(key => getComputedStyle(key).backgroundColor)
  await key.evaluate(key => key.classList.add('pointer-hover'))
  await key.hover()
  await expect(key).toHaveCSS('box-shadow', 'none')
  await expect(key).toHaveCSS('scale', '1')
  await key.click()
  expect(await key.evaluate(key => key.getAnimations().length)).toBe(0)
  await expect(key).toHaveCSS('background-color', staticColor)
  expect(keyboard.focusMessages('switch')).toEqual([])
  expect(sounds).toEqual([])
  await expect(page.locator('#keyboard-voice-input')).toBeFocused()
})

test('a monochrome mode image follows theme color without changing its mask', async ({ page, keyboard }) => {
  await page.locator('#keyboard-voice-input').focus()
  keyboard.operation('switchIcon', {
    kind: 'image', enabled: true, tooltip: '', tint: true, width: 1, height: 1, rgba: '/////w==',
  })
  const image = page.locator('.ime-mode-mask')
  await expect(image).toBeVisible()
  const mask = await image.evaluate(image => getComputedStyle(image).maskImage)
  expect(mask).toContain('data:image/png;')
  await page.locator('.ime-switch-key').evaluate(key => key.style.color = 'rgb(255, 0, 0)')
  await expect(image).toHaveCSS('background-color', 'rgb(255, 0, 0)')
  await expect(image).toHaveCSS('mask-image', mask)
})
