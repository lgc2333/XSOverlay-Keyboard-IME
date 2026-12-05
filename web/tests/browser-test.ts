import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    messages: string[]
  }
}

export const test = base.extend({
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

export async function installTestKeyboardIme(page: Page): Promise<void> {
  const bundle = await page.request.get('/plugin.js')
  await expect(bundle).toBeOK()
  await page.addScriptTag({ content: await bundle.text() })
}
