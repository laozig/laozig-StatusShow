import { RpcClient, type RpcState } from './client'

export interface BackendToken {
  name: string
  backend_url: string
  token: string
}

export interface PoolEntry {
  id: string
  name: string
  backendUrl: string
  client: RpcClient
}

export type PoolConnectionState = 'connected' | 'degraded' | 'reconnecting' | 'connecting'

export class BackendPool {
  entries: PoolEntry[]

  constructor(tokens: BackendToken[]) {
    this.entries = tokens.map((t, i) => ({
      id: `${i}:${t.name}`,
      name: t.name,
      backendUrl: t.backend_url,
      client: new RpcClient(t.backend_url, t.token, t.name),
    }))
  }

  getConnectionState(): PoolConnectionState {
    if (!this.entries.length) return 'connecting'
    let open = 0
    let reconnecting = 0
    for (const e of this.entries) {
      const s: RpcState = e.client.state
      if (s === 'open') open++
      else if (s === 'reconnecting' || s === 'closed') reconnecting++
    }
    if (open === this.entries.length) return 'connected'
    if (open > 0) return 'degraded'
    if (reconnecting > 0) return 'reconnecting'
    return 'connecting'
  }

  subscribeState(cb: (state: PoolConnectionState) => void): () => void {
    const notify = () => cb(this.getConnectionState())
    const unsubs = this.entries.map(e => e.client.onStateChange(notify))
    return () => {
      for (const u of unsubs) u()
    }
  }

  async fanout<T, A extends unknown[]>(
    method: (client: RpcClient, ...args: A) => Promise<T>,
    ...args: A
  ) {
    const settled = await Promise.allSettled(
      this.entries.map(e => method(e.client, ...args).then(rows => ({ source: e.name, rows }))),
    )
    const ok: { source: string; rows: T }[] = []
    const errors: { source: string; error: unknown }[] = []
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') ok.push(r.value)
      else errors.push({ source: this.entries[i].name, error: r.reason })
    })
    return { ok, errors }
  }

  close() {
    for (const e of this.entries) e.client.close()
  }
}
