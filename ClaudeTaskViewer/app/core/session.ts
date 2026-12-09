// Model: data shapes shared by every layer.
export type Status = 'idle' | 'working' | 'waiting' | 'done' | 'ended'

export interface Session {
  id: string
  name: string
  status: Status
  updatedAt: number
  lines: string[]
  running?: boolean // a prompt sent from the app is executing
}

export interface Approval {
  id: string
  sessionId: string
  tool: string
  summary: string
  createdAt: number
}

// What the relay allows; both default off.
export interface Caps {
  remote: boolean
  stt: boolean
}

export type ConnState = 'off' | 'connecting' | 'connected' | 'reconnecting'

export const byRecent = (list: Session[]) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)
