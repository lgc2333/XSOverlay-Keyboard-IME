export const ApiObject: { sender: string }
export const Client: { Socket: WebSocket | null }
export function Send(command: string, jsonData: string | null, rawData: string | null): void
export function RequestKeyboardInputFocus(element: HTMLElement): void
export function ReleaseKeyboardInputFocus(): void
