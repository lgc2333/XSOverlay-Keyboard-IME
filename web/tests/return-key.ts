import type { Page } from '@playwright/test'
import type { KeyboardPage } from './overlay-page'

export async function pressReturn(page: Page, input: 'DOM' | 'pointer' | 'touch'): Promise<boolean | undefined> {
  if (input === 'DOM') {
    await page.keyboard.press('Enter')
    return
  }
  return page.locator('#key-RETURN').evaluate((key, input) => {
    const touch = new Touch({ identifier: 7, target: key })
    const press = input === 'pointer'
      ? new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse' })
      : new TouchEvent('touchstart', { bubbles: true, cancelable: true, changedTouches: [touch] })
    const release = input === 'pointer'
      ? new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'mouse' })
      : new TouchEvent('touchend', { bubbles: true, changedTouches: [touch] })
    key.dispatchEvent(press)
    key.dispatchEvent(release)
    return press.defaultPrevented
  }, input)
}

export async function observeReturnSound(page: Page, keyboard: KeyboardPage): Promise<void> {
  await page.route('**/apps/UserInterface/Default/Keyboard/js/keyboard-audio.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `export function createKeyboardAudio() {
      return { update() {}, dispose() {}, play() { window.messages.push('plugin-return-feedback') } }
    }`,
  }))
  keyboard.send('UpdateKeyboardConfiguration', { soundPacks: ['test'] })
  keyboard.send('UpdateSettings', { KeyboardTypingSounds: true, KeyboardSoundpackIndex: 0 })
}

export function nativeSubmits(page: Page): Promise<number> {
  return page.evaluate(() => window.messages.filter((message) => message === 'native-submit').length)
}

export function returnSounds(page: Page): Promise<number> {
  return page.evaluate(() => window.messages.filter((message) => message === 'plugin-return-feedback').length)
}
