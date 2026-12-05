import { Client, Send } from '/apps/Shared/js/api.js'
import { Dropdown } from '/apps/UserInterface/Default/Shared/js/uiComponentsDropdowns.js'
import type { PreeditPlacement } from './ime-view'
import { observeOverlaySocket } from './overlay-socket'

const SettingsRoot = '#uiContainer'
const KeyboardLayout = '#Page_Keyboard > #Layout'
const Command = 'XSOverlayKeyboardImeSettings'
const Options: { placement: PreeditPlacement; label: string }[] = [
  { placement: 'CandidateBar', label: 'Left of candidates' },
  { placement: 'AboveComposer', label: 'Above the text box' },
]
let dropdown: ReturnType<typeof Dropdown> | null = null
let placement: PreeditPlacement | null = null

function refresh(): void {
  if (dropdown == null) return
  dropdown.button.disabled = placement == null
  if (placement == null) dropdown.close()
  else dropdown.setIndex(Options.findIndex((option) => option.placement === placement))
}

function mount(): boolean {
  const layout = document.querySelector(KeyboardLayout)
  if (layout == null) return false

  const divider = document.createElement('div')
  divider.className = 'divider'
  divider.dataset.xsoComponent = 'divider'

  const row = document.createElement('div')
  row.className = 'container-stretch-padding flex-row'
  const title = document.createElement('span')
  title.className = 'theme-font-contrast whitespace-pre'
  title.id = 'keyboard-ime-preedit-placement-title'
  title.textContent = 'Preedit position'
  row.append(title)
  layout.append(divider, row)

  dropdown = Dropdown(row, 'down', Options.map((option) => option.label), 0, 38, 2, 300, 40, 1, false, {
    closeOnMouseLeave: false,
    autoFlip: true,
  })
  dropdown.dropdown.classList.add('settings-dropdown')
  dropdown.button.setAttribute('aria-labelledby', title.id)
  refresh()
  dropdown.onChange((_, index) => {
    const selected = Options[index]
    if (selected != null && Client.Socket?.readyState === WebSocket.OPEN)
      Send(Command, null, selected.placement)
    else
      refresh()
  })
  return true
}

const root = document.querySelector(SettingsRoot)
if (root != null && !mount()) {
  const observer = new MutationObserver(() => {
    if (mount()) observer.disconnect()
  })
  observer.observe(root, { childList: true, subtree: true })
}

observeOverlaySocket('systemui_settings', (socket) => {
  socket.addEventListener('message', (event: MessageEvent<string>) => {
    if (socket !== Client.Socket) return
    const message = JSON.parse(event.data) as { sender: string; command: string; jsonData: string }
    if (message.sender !== 'xsoverlay' || message.command !== Command) return
    if (!Options.some((option) => JSON.stringify(option.placement) === message.jsonData)) return
    placement = JSON.parse(message.jsonData) as PreeditPlacement
    refresh()
  })
  socket.addEventListener('close', () => {
    if (socket !== Client.Socket) return
    placement = null
    refresh()
  }, { once: true })

  const request = () => {
    if (socket === Client.Socket && socket.readyState === WebSocket.OPEN) Send(Command, null, null)
  }
  if (socket.readyState === WebSocket.OPEN) request()
  else socket.addEventListener('open', request, { once: true })
})
