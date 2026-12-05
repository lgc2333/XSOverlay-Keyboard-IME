import { ApiObject, Client } from '/apps/Shared/js/api.js'

export function observeOverlaySocket(sender: string, observe: (socket: WebSocket) => void): void {
  function onSocket(socket: WebSocket | null): void {
    if (socket != null && ApiObject.sender === sender) observe(socket)
  }

  function start(): void {
    // The vendor's reconnect path replaces Client.Socket without emitting an event.
    let socket = Client.Socket
    Object.defineProperty(Client, 'Socket', {
      configurable: true,
      enumerable: true,
      get: () => socket,
      set: (value: WebSocket | null) => {
        if (socket === value) return
        socket = value
        onSocket(value)
      },
    })
    onSocket(socket)
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', start, { once: true })
  } else {
    start()
  }
}
