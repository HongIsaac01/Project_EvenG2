import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { Session } from './session'
import type { Device } from './device'

// Persisted via the bridge so state survives Android killing the WebView.
export function createStorage(bridge: EvenAppBridge) {
  const parse = (raw: string): Session[] => { try { return JSON.parse(raw) || [] } catch { return [] } }
  const parseDevice = (raw: string): Device | null => { try { const d = JSON.parse(raw); return d?.id && d?.key ? d : null } catch { return null } }
  return {
    async load() {
      return {
        device: parseDevice(await bridge.getLocalStorage('device')),
        url: (await bridge.getLocalStorage('relayUrl')) || '',
        sttEnabled: (await bridge.getLocalStorage('sttEnabled')) === '1',
        recLimit: Number((await bridge.getLocalStorage('recLimit')) || 60),
        sessions: parse(await bridge.getLocalStorage('sessions')),
      }
    },
    saveRelay(device: Device | null, url: string) {
      bridge.setLocalStorage('device', device ? JSON.stringify(device) : '')
      bridge.setLocalStorage('relayUrl', url)
    },
    saveStt(on: boolean) {
      bridge.setLocalStorage('sttEnabled', on ? '1' : '0')
    },
    saveRecLimit(sec: number) {
      bridge.setLocalStorage('recLimit', String(sec))
    },
    saveSessions(sessions: Session[]) {
      bridge.setLocalStorage('sessions', JSON.stringify(sessions))
    },
  }
}

export type Storage = ReturnType<typeof createStorage>
