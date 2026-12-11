import { expect, test } from './browser-test'
import { openKeyboardPage, openSettingsPage } from './overlay-page'

test('the preedit dropdown reports each selection and follows the setting reported by the host', async ({ page, request }) => {
  test.skip(
    !(await request.get('/apps/UserInterface/Default/Shared/js/uiComponentsDropdowns.js')).ok(),
    'Requires the installed XSOverlay dropdown module.',
  )
  const settings = await openSettingsPage(page, '<div id="uiContainer"></div>')
  const command = 'XSOverlayKeyboardImeSettings'
  const valuesSent = () => settings.commands.filter((entry) => entry.command === command).map((entry) => entry.rawData)
  await expect.poll(valuesSent).toEqual([null])
  await page.locator('#uiContainer').evaluate((root) => {
    root.innerHTML = '<div id="Page_Keyboard"><div id="Layout"></div></div>'
  })
  const dropdown = page.getByRole('button', { name: 'Preedit position' })
  await expect(dropdown).toBeDisabled()
  settings.send(command, 'CandidateBar')
  await expect(dropdown).toBeEnabled()
  await expect(dropdown).toHaveText('Left of candidates')

  await dropdown.click()
  await page.getByRole('option', { name: 'Above the text box' }).click()
  await expect.poll(valuesSent).toEqual([null, 'AboveComposer'])
  settings.send(command, 'AboveComposer')
  await expect(dropdown).toHaveText('Above the text box')

  await dropdown.click()
  await page.getByRole('option', { name: 'Left of candidates' }).click()
  await expect.poll(valuesSent).toEqual([null, 'AboveComposer', 'CandidateBar'])
  settings.send(command, 'CandidateBar')
  await expect(dropdown).toHaveText('Left of candidates')
})

test('a host placement update moves live preedit and restores the original top padding', async ({ page }) => {
  const host = await openKeyboardPage(page, `
    <div id="keyboard-container" style="padding-top: 8px">
      <div id="keyboard-composer-wrap"><input id="keyboard-voice-input"></div>
      <div id="keyboard-background"></div>
    </div>`)
  const input = page.locator('#keyboard-voice-input')
  const keyboard = page.locator('#keyboard-container')
  const candidatesPreedit = page.locator('#keyboard-ime-bar > #keyboard-ime-preedit')
  const composerPreedit = page.locator('#keyboard-composer-wrap > #keyboard-ime-preedit')
  await input.fill('before')
  host.operation('composition', {
    preedit: 'ni', candidates: ['你'], selected: 0, composing: true,
    selectionStart: 2, selectionEnd: 2,
  })
  await expect(candidatesPreedit).toHaveText('ni')
  await expect(keyboard).toHaveCSS('padding-top', '8px')

  host.operation('preeditPlacement', 'AboveComposer')
  await expect(composerPreedit).toHaveText('ni')
  await expect(keyboard).toHaveCSS('padding-top', '42px')
  await expect(input).toHaveValue('before')

  host.operation('preeditPlacement', 'CandidateBar')
  await expect(candidatesPreedit).toHaveText('ni')
  await expect(keyboard).toHaveCSS('padding-top', '8px')
})
