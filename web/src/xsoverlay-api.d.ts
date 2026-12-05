export const ApiObject: { sender: string }
export const Client: { Socket: WebSocket | null }
export function Send(command: string, jsonData: string, rawData: string | null): void
