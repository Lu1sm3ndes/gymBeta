let fallbackCounter = 0

export function createId(): string {
  const cryptoApi = globalThis.crypto
  const uuid = cryptoApi?.randomUUID?.()
  if (uuid) return uuid

  if (cryptoApi?.getRandomValues) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  fallbackCounter += 1
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${fallbackCounter.toString(36)}`
}
