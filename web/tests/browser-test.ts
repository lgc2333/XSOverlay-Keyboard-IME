import { expect, test as base } from '@playwright/test'
import { openKeyboardPage } from './overlay-page'
import type { KeyboardPage } from './overlay-page'

declare global {
  interface Window {
    messages: string[]
  }
}

export const test = base.extend<{ keyboard: KeyboardPage }>({
  keyboard: async ({ page }, use) => {
    await use(await openKeyboardPage(page))
  },
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await use(page)
    expect(errors).toEqual([])
  },
})

export { expect }
