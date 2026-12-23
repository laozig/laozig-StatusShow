import { useEffect, useRef, useState } from 'react'
import type { SiteConfig } from '../types'

// traffic-billing-worker 的 /list 返回的单节点视图
export interface BillingView {
  uuid: string
  name: string
  enabled: boolean
  mode: 'outbound' | 'inbound' | 'both'
  billing_day: number
  quota_gb: number | null
  used_bytes: number
  used_gb: number
  percent: number | null
  remaining_gb: number | null
  alerts_triggered: Record<string, boolean>
  current_period_start: number | null
  last_update: number | null
}

const ROUTE = '/nodeget/worker-route/traffic-billing/list'
const INTERVAL_MS = 30_000
const HTTP_TIMEOUT_MS = 10_000

// 后端 backend_url 为 wss://host[/path]，worker HTTP 路由在同 host 的 https origin 下
function baseFrom(backendUrl: string): string | null {
  try {
    const u = new URL(backendUrl)
    if (u.protocol === 'wss:') u.protocol = 'https:'
    else if (u.protocol === 'ws:') u.protocol = 'http:'
    else if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return u.origin
  } catch {
    return null
  }
}

const MODE_LABEL: Record<string, string> = { outbound: '出网', inbound: '入网', both: '双向' }

export function fmtGb(gb: number): string {
  if (!Number.isFinite(gb)) return '0 GB'
  return gb >= 1024 ? `${(gb / 1024).toFixed(2)} TB` : `${gb.toFixed(2)} GB`
}

// 卡片/表格展示文本:有配额 → 用量/配额·占比;不限额 → 用量·方向
export function billingText(b: BillingView): string {
  const used = fmtGb(b.used_gb || 0)
  if (b.quota_gb != null && b.quota_gb > 0) {
    const pct = b.percent != null && Number.isFinite(b.percent) ? b.percent : 0
    return `${used} / ${fmtGb(b.quota_gb)} · ${pct}%`
  }
  return `${used} · ${MODE_LABEL[b.mode] || b.mode}`
}

// 告警着色:≥95%/已触发0.95 → 红;≥80%/已触发0.8 → 黄
export function billingClass(b: BillingView): string {
  const a = b.alerts_triggered || {}
  const over = (b.percent != null && b.percent >= 95) || a['0.95'] === true
  if (over) return 'text-rose-600 dark:text-rose-400'
  const warn = (b.percent != null && b.percent >= 80) || a['0.8'] === true
  return warn ? 'text-amber-600 dark:text-amber-400' : ''
}

function billingEqual(a: BillingView | undefined, b: BillingView): boolean {
  if (!a) return false
  const a08 = !!a.alerts_triggered?.['0.8']
  const b08 = !!b.alerts_triggered?.['0.8']
  const a95 = !!a.alerts_triggered?.['0.95']
  const b95 = !!b.alerts_triggered?.['0.95']
  return (
    a.enabled === b.enabled &&
    a.mode === b.mode &&
    a.billing_day === b.billing_day &&
    a.quota_gb === b.quota_gb &&
    a.used_bytes === b.used_bytes &&
    a.used_gb === b.used_gb &&
    a.percent === b.percent &&
    a.remaining_gb === b.remaining_gb &&
    a.last_update === b.last_update &&
    a08 === b08 &&
    a95 === b95
  )
}

// 轮询所有后端的 traffic-billing /list，按 uuid 合并为 Map
export function useTrafficBilling(config: SiteConfig | null): Map<string, BillingView> {
  const [map, setMap] = useState<Map<string, BillingView>>(new Map())
  const basesRef = useRef<string[]>([])

  useEffect(() => {
    const set = new Set<string>()
    for (const t of config?.site_tokens ?? []) {
      const b = baseFrom(t.backend_url)
      if (b) set.add(b)
    }
    basesRef.current = [...set]
    if (!basesRef.current.length) {
      setMap(new Map())
      return
    }

    let stopped = false
    let loading = false
    let lastLoadAt = 0
    const lifecycleAc = new AbortController()
    const perBase = new Map<string, BillingView[]>()

    const load = async () => {
      if (stopped || loading || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      loading = true
      lastLoadAt = Date.now()
      let updated = false
      try {
        await Promise.all(
          basesRef.current.map(async base => {
            const ac = new AbortController()
            const onAbort = () => ac.abort()
            lifecycleAc.signal.addEventListener('abort', onAbort, { once: true })
            const timer = setTimeout(() => ac.abort(), HTTP_TIMEOUT_MS)
            try {
              const r = await fetch(base + ROUTE, { cache: 'no-store', signal: ac.signal })
              if (!r.ok) return
              const d = await r.json()
              if (d && d.ok && Array.isArray(d.nodes)) {
                perBase.set(base, d.nodes as BillingView[])
                updated = true
              }
            } catch {
              /* 后端/worker 不可用时静默,保留该后端上次数据 */
            } finally {
              clearTimeout(timer)
              lifecycleAc.signal.removeEventListener('abort', onAbort)
            }
          }),
        )
        if (!stopped && updated) {
          const merged = new Map<string, BillingView>()
          for (const nodes of perBase.values()) {
            for (const n of nodes) {
              if (n?.uuid) merged.set(n.uuid, n)
            }
          }
          setMap(prev => {
            let changed = prev.size !== merged.size
            const next = new Map<string, BillingView>()
            for (const [uuid, item] of merged) {
              const prevItem = prev.get(uuid)
              if (billingEqual(prevItem, item)) {
                next.set(uuid, prevItem!)
              } else {
                changed = true
                next.set(uuid, item)
              }
            }
            return changed ? next : prev
          })
        }
      } finally {
        loading = false
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadAt >= 5000) {
        load()
      }
    }

    load()
    const timer = setInterval(load, INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      lifecycleAc.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [config])

  return map
}
