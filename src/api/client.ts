const CONNECT_TIMEOUT_MS = 8000
const RECONNECT_DELAY_MS = 2000
const CALL_TIMEOUT_MS = 10000

const DEBUG = import.meta.env.DEV
const log = (name: string, ...args: unknown[]) => {
  if (DEBUG) console.log(`%c[rpc ${name}]`, 'color:#06b6d4', ...args)
}
const warn = (name: string, ...args: unknown[]) => {
  if (DEBUG) console.warn(`[rpc ${name}]`, ...args)
}

let seq = 0
const nextId = () => `${++seq}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`

interface Pending {
  method: string
  sentAt: number
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class RpcClient {
  private url: string
  private token: string
  private name: string
  private ws: WebSocket | null = null
  private pending = new Map<string, Pending>()
  private outbox: { id: string; payload: string }[] = []
  private closed = false
  private connectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private failInitial: ((msg: string) => void) | null = null
  opened: Promise<void>

  constructor(url: string, token: string, name?: string) {
    this.url = url
    this.token = token
    this.name = name || url

    this.opened = new Promise<void>((resolve, reject) => {
      let done = false
      const ok = () => {
        if (done) return
        done = true
        this.failInitial = null
        resolve()
      }
      const fail = (msg: string) => {
        if (done) return
        done = true
        this.failInitial = null
        reject(new Error(msg))
      }
      this.failInitial = fail
      this.connect(ok, fail)
    })
    // 防止在无人 await opened 时（如未连上即 close）触发 unhandledrejection；await this.opened 仍会正常 reject
    this.opened.catch(() => {})
  }

  private clearTimers() {
    if (this.connectTimer != null) {
      clearTimeout(this.connectTimer)
      this.connectTimer = null
    }
    if (this.reconnectTimer != null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private connect(ok: () => void, fail: (msg: string) => void) {
    if (this.closed) return
    this.clearTimers()
    const t0 = performance.now()
    log(this.name, 'connecting →', this.url)

    const ws = new WebSocket(this.url)
    this.ws = ws
    let opened = false

    this.connectTimer = setTimeout(() => {
      if (this.ws !== ws || opened) return
      this.connectTimer = null
      ws.close()
      fail(`连接 ${this.url} 超时`)
    }, CONNECT_TIMEOUT_MS)

    ws.onopen = () => {
      if (this.ws !== ws || this.closed) {
        ws.close()
        return
      }
      opened = true
      if (this.connectTimer != null) {
        clearTimeout(this.connectTimer)
        this.connectTimer = null
      }
      log(this.name, `open in ${(performance.now() - t0).toFixed(0)}ms (flush ${this.outbox.length})`)
      ok()
      // 首次连接曾失败会让 opened 永久 reject,这里用已兑现的 Promise 覆盖,确保重连后 call 可用
      this.opened = Promise.resolve()
      // 重连后只重发仍在等待的请求,已超时/已结算的丢弃
      const queued = this.outbox
      this.outbox = []
      for (const m of queued) {
        if (!this.pending.has(m.id)) continue
        try {
          ws.send(m.payload)
        } catch (err) {
          const p = this.pending.get(m.id)
          if (p) {
            this.pending.delete(m.id)
            clearTimeout(p.timer)
            p.reject(err instanceof Error ? err : new Error(String(err)))
          }
        }
      }
    }

    ws.onmessage = e => {
      if (this.ws !== ws) return
      const data = typeof e.data === 'string' ? e.data : String(e.data)
      let msg: { id?: string | number | null; result?: unknown; error?: { code?: number; message?: string } }
      try { msg = JSON.parse(data) } catch { return }
      if (msg.id == null) return
      const id = String(msg.id)
      const p = this.pending.get(id)
      if (!p) return
      this.pending.delete(id)
      clearTimeout(p.timer)
      const dt = (performance.now() - p.sentAt).toFixed(0)
      if (msg.error) {
        warn(this.name, `← ${p.method} (${dt}ms) error`, msg.error)
        p.reject(new Error(msg.error.message || 'rpc error'))
      } else {
        log(this.name, `← ${p.method} ${dt}ms ${data.length}B (pending=${this.pending.size})`)
        p.resolve(msg.result)
      }
    }

    ws.onclose = ev => {
      if (this.ws !== ws) return
      if (this.connectTimer != null) {
        clearTimeout(this.connectTimer)
        this.connectTimer = null
      }
      this.ws = null
      if (!opened) {
        warn(this.name, `close before open code=${ev.code}`)
        fail(`无法连接 ${this.url}`)
      } else {
        log(this.name, `close code=${ev.code} pending=${this.pending.size}`)
        // 已发送但未收到响应的在途请求立刻失败，避免调用方白等 10-20s 超时
        const queuedIds = new Set(this.outbox.map(m => m.id))
        for (const [id, p] of [...this.pending.entries()]) {
          if (queuedIds.has(id)) continue
          this.pending.delete(id)
          clearTimeout(p.timer)
          p.reject(new Error(`${p.method} 连接断开`))
        }
      }
      if (!this.closed) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null
          this.connect(ok, fail)
        }, RECONNECT_DELAY_MS)
      }
    }

    ws.onerror = () => {
      if (this.ws === ws) warn(this.name, 'ws error')
    }
  }

  async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeout = CALL_TIMEOUT_MS,
  ): Promise<T> {
    if (this.closed) throw new Error('connection closed')
    await this.opened
    if (this.closed) throw new Error('connection closed')
    const id = nextId()
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      method,
      params: { token: this.token, ...params },
      id,
    })
    const queued = this.ws?.readyState !== WebSocket.OPEN
    log(this.name, `→ ${method} ${queued ? '(queued)' : ''} ${payload.length}B`)

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        this.outbox = this.outbox.filter(m => m.id !== id)
        warn(this.name, `× ${method} timeout ${timeout}ms`)
        reject(new Error(`${method} 超时`))
      }, timeout)
      this.pending.set(id, {
        method,
        sentAt: performance.now(),
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      })
      if (queued) {
        this.outbox.push({ id, payload })
      } else {
        try {
          this.ws!.send(payload)
        } catch (err) {
          this.pending.delete(id)
          clearTimeout(timer)
          reject(err instanceof Error ? err : new Error(String(err)))
        }
      }
    })
  }

  close() {
    this.closed = true
    this.clearTimers()
    this.failInitial?.('connection closed')
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(new Error('connection closed'))
    }
    this.pending.clear()
    this.outbox = []
    const ws = this.ws
    this.ws = null
    ws?.close()
  }
}
