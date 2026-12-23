import { useEffect, useState } from 'react'
import { taskQuery } from '../api/methods'
import { BackendPool, type PoolEntry } from '../api/pool'
import type { SiteConfig, TaskQueryResult } from '../types'

export interface StreamUnlockView {
  key: string
  label: string
  status: string
  region: string | null
  message: string | null
  hasV6: boolean | null
  updatedAt: number | null
}

export const STREAM_UNLOCK_TASKS = [
  'stream_unlock_youtube_ipv4',
  'stream_unlock_netflix_ipv4',
  'stream_unlock_youtube_ipv6',
  'stream_unlock_netflix_ipv6',
] as const

type StreamUnlockKey = (typeof STREAM_UNLOCK_TASKS)[number]

const LABELS: Record<StreamUnlockKey, string> = {
  stream_unlock_youtube_ipv4: 'YouTube IPv4',
  stream_unlock_netflix_ipv4: 'Netflix IPv4',
  stream_unlock_youtube_ipv6: 'YouTube IPv6',
  stream_unlock_netflix_ipv6: 'Netflix IPv6',
}

const SHORT: Record<StreamUnlockKey, string> = {
  stream_unlock_youtube_ipv4: 'YT4',
  stream_unlock_netflix_ipv4: 'NF4',
  stream_unlock_youtube_ipv6: 'YT6',
  stream_unlock_netflix_ipv6: 'NF6',
}

const ROUTE = '/nodeget/worker-route/stream-unlock/results'
const INTERVAL_MS = 60_000
const HTTP_TIMEOUT_MS = 10_000
const QUERY_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000
const QUERY_TIMEOUT_MS = 15_000
const QUERY_LIMIT = 500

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

function toText(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function taskOrder(key: string) {
  const i = STREAM_UNLOCK_TASKS.indexOf(key as (typeof STREAM_UNLOCK_TASKS)[number])
  return i >= 0 ? i : STREAM_UNLOCK_TASKS.length
}

export function streamUnlockShortLabel(key: string) {
  return SHORT[key as keyof typeof SHORT] || key
}

export function streamUnlockToneClass(status: string, _message?: string | null) {
  const s = (status || '').trim().toLowerCase()
  // 绿：解锁 / 有会员
  if (s === 'yes' || s === 'success') {
    return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  }
  // 黄：受限但能连——无会员(送中)/google.cn/Netflix 仅自制剧
  if (s === 'noprem' || s === 'cn' || s === 'org' || s === 'partial') {
    return 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
  // 灰：失败 / 连不上 / 无结果
  return 'border-border bg-muted text-muted-foreground'
}

export function streamUnlockCompactText(item: StreamUnlockView) {
  const region =
    item.region && item.region.toLowerCase() !== 'n/a'
      ? ` ${item.region.toUpperCase()}`
      : ''
  return `${streamUnlockShortLabel(item.key)}${region}`
}

// 单栈机没有 IPv6 出口 → v6 探测脚本预检 has_v6=false。
// 只有每个 v6 项都明确 hasV6===false 才丢弃 v6（卡片只显示 v4）；
// hasV6=null（老数据/未知）时保守保留，避免把双栈机误判成单栈。
function filterDeadIpv6(views: StreamUnlockView[]): StreamUnlockView[] {
  const v6 = views.filter(v => v.key.endsWith('_ipv6'))
  if (!v6.length) return views
  const noV6Outlet = v6.every(v => v.hasV6 === false)
  return noV6Outlet ? views.filter(v => !v.key.endsWith('_ipv6')) : views
}

type WorkerResultItem = {
  status?: string
  region?: string | null
  has_v6?: boolean | null
  timestamp?: number | null
  error?: string | null
}

type WorkerAgentRow = {
  uuid: string
  name?: string
  youtube?: {
    ipv4?: WorkerResultItem | null
    ipv6?: WorkerResultItem | null
  }
  netflix?: {
    ipv4?: WorkerResultItem | null
    ipv6?: WorkerResultItem | null
  }
}

type WorkerResultsPayload = {
  ok?: boolean
  agents?: WorkerAgentRow[]
}

type TokenWithBase = SiteConfig['site_tokens'][number] & { __base: string }

function normalizePayload(
  key: StreamUnlockKey,
  payload: Record<string, unknown>,
  fallbackTs?: number | null,
): StreamUnlockView | null {
  const region = toText(payload.region).trim()
  const rawError = toText(payload.error).trim()
  let status = toText(payload.status).trim().toLowerCase()
  let message = rawError || ''

  if (!status && typeof payload.blocked === 'boolean') {
    status = payload.blocked ? 'no' : 'yes'
  }
  if (!status) status = 'pending'

  if (key.startsWith('stream_unlock_youtube')) {
    if (status === 'yes' || status === 'success') {
      if (!message) message = 'Premium 可用'
    } else if (status === 'noprem') {
      if (!message) message = '无 Premium'
    } else if (status === 'cn') {
      if (!message) message = '送中 (google.cn)'
    } else if (status === 'no') {
      if (!message) message = '不支持'
    } else if (status === 'bad') {
      if (!message) message = '失败'
    } else {
      status = 'pending'
      if (!message) message = '无结果'
    }
  } else {
    if (status === 'yes' || status === 'success') {
      if (!message) message = '完整解锁'
    } else if (status === 'org' || status === 'partial') {
      if (!message) message = '仅自制剧'
    } else if (status === 'no') {
      if (!message) message = '未解锁'
    } else if (status === 'bad') {
      if (!message) message = '失败'
    } else {
      status = 'pending'
      if (!message) message = '无结果'
    }
  }

  const ts =
    typeof payload.timestamp === 'number' && Number.isFinite(payload.timestamp)
      ? payload.timestamp
      : typeof fallbackTs === 'number' && Number.isFinite(fallbackTs)
        ? fallbackTs
        : null

  return {
    key,
    label: LABELS[key],
    status,
    region: region || null,
    message: message || null,
    hasV6: typeof payload.has_v6 === 'boolean' ? payload.has_v6 : null,
    updatedAt: ts,
  }
}

function extractViews(agent: WorkerAgentRow): StreamUnlockView[] {
  const views: StreamUnlockView[] = []
  const yt4 = agent.youtube?.ipv4 && normalizePayload('stream_unlock_youtube_ipv4', agent.youtube.ipv4)
  const nf4 = agent.netflix?.ipv4 && normalizePayload('stream_unlock_netflix_ipv4', agent.netflix.ipv4)
  const yt6 = agent.youtube?.ipv6 && normalizePayload('stream_unlock_youtube_ipv6', agent.youtube.ipv6)
  const nf6 = agent.netflix?.ipv6 && normalizePayload('stream_unlock_netflix_ipv6', agent.netflix.ipv6)

  if (yt4) views.push(yt4)
  if (nf4) views.push(nf4)
  if (yt6) views.push(yt6)
  if (nf6) views.push(nf6)
  return views
}

function parseExecuteJson(executeText: string): Record<string, unknown> | null {
  const lines = executeText
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]
    if (!line.startsWith('{') || !line.endsWith('}')) continue
    try {
      const parsed = JSON.parse(line)
      if (isRecord(parsed)) return parsed
    } catch {
      // ignore invalid banner lines
    }
  }

  return null
}

function parseTaskPayload(row: TaskQueryResult): Record<string, unknown> | null {
  const raw = row.task_event_result
  if (!isRecord(raw)) return null

  const executeRaw = raw.execute
  if (typeof executeRaw === 'string') return parseExecuteJson(executeRaw)
  if (isRecord(executeRaw)) return executeRaw
  return null
}

function parseTaskRow(key: StreamUnlockKey, row: TaskQueryResult): StreamUnlockView | null {
  const payload = parseTaskPayload(row)
  if (!payload) return null
  return normalizePayload(key, payload, row.timestamp)
}

function mergeViews(next: Map<string, StreamUnlockView[]>, uuid: string, views: StreamUnlockView[]) {
  const current = next.get(uuid) ? [...(next.get(uuid) ?? [])] : []

  for (const view of views) {
    const idx = current.findIndex(item => item.key === view.key)
    if (idx < 0) current.push(view)
    else if ((view.updatedAt ?? 0) >= (current[idx].updatedAt ?? 0)) current[idx] = view
  }

  current.sort((a, b) => taskOrder(a.key) - taskOrder(b.key))
  next.set(uuid, current)
}

function viewsEqual(a: StreamUnlockView[] | undefined, b: StreamUnlockView[]): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (
      x.key !== y.key ||
      x.status !== y.status ||
      x.region !== y.region ||
      x.message !== y.message ||
      x.hasV6 !== y.hasV6 ||
      x.updatedAt !== y.updatedAt
    ) {
      return false
    }
  }
  return true
}

async function loadFromRoute(
  base: string,
  next: Map<string, StreamUnlockView[]>,
  parentSignal?: AbortSignal,
) {
  const ac = new AbortController()
  const onParentAbort = () => ac.abort()
  if (parentSignal) {
    if (parentSignal.aborted) ac.abort()
    else parentSignal.addEventListener('abort', onParentAbort, { once: true })
  }
  const timer = setTimeout(() => ac.abort(), HTTP_TIMEOUT_MS)
  try {
    const r = await fetch(base + ROUTE, { cache: 'no-store', signal: ac.signal })
    if (r.status === 401 || r.status === 403) return false
    if (!r.ok) throw new Error(`stream-unlock route ${r.status}`)

    const d = (await r.json()) as WorkerResultsPayload
    if (!d?.ok || !Array.isArray(d.agents)) return true

    for (const agent of d.agents) {
      if (!agent?.uuid) continue
      const views = extractViews(agent)
      if (views.length) mergeViews(next, agent.uuid, views)
    }
    return true
  } finally {
    clearTimeout(timer)
    parentSignal?.removeEventListener('abort', onParentAbort)
  }
}

function latestByUuid(rows: TaskQueryResult[] | undefined) {
  const latest = new Map<string, TaskQueryResult>()
  if (!Array.isArray(rows)) return latest
  for (const row of rows) {
    if (!row?.uuid) continue
    const prev = latest.get(row.uuid)
    if (!prev || row.timestamp > prev.timestamp) latest.set(row.uuid, row)
  }
  return latest
}

async function queryLatestByUuid(
  client: PoolEntry['client'],
  cronSource: string,
  since: number,
) {
  const rows = await taskQuery(
    client,
    [
      { cron_source: cronSource },
      { type: 'execute' },
      { timestamp_from: since },
      { limit: QUERY_LIMIT },
    ],
    QUERY_TIMEOUT_MS,
  )
  return latestByUuid(rows)
}

async function loadFromTaskQuery(
  tokens: TokenWithBase[],
  perBase: Map<string, Map<string, StreamUnlockView[]>>,
  existingPool?: BackendPool | null,
  onTempPool?: (pool: BackendPool | null) => void,
): Promise<boolean> {
  if (!tokens.length) return false

  // 优先复用 useNodes 已建立的长连接池,避免每 60s 重复建连/断连 WebSocket
  const targets: { entry: PoolEntry; base: string }[] = []
  const missingTokens: TokenWithBase[] = []

  for (const token of tokens) {
    const shared = existingPool?.entries.find(
      e => e.backendUrl === token.backend_url && e.name === token.name,
    )
    if (shared) targets.push({ entry: shared, base: token.__base })
    else missingTokens.push(token)
  }

  let tempPool: BackendPool | null = null
  if (missingTokens.length) {
    tempPool = new BackendPool(missingTokens)
    onTempPool?.(tempPool)
    tempPool.entries.forEach((entry, idx) => {
      targets.push({ entry, base: missingTokens[idx].__base })
    })
  }

  const since = Date.now() - QUERY_LOOKBACK_MS
  let updated = false

  try {
    await Promise.allSettled(
      targets.map(async ({ entry, base }) => {
        const results = await Promise.allSettled([
          queryLatestByUuid(entry.client, 'YouTube IPv4', since),
          queryLatestByUuid(entry.client, 'Netflix IPv4', since),
          queryLatestByUuid(entry.client, 'YouTube IPv6', since),
          queryLatestByUuid(entry.client, 'Netflix IPv6', since),
        ])

        const okCount = results.filter(r => r.status === 'fulfilled').length
        if (!okCount) return

        const yt4Rows = results[0].status === 'fulfilled' ? results[0].value : new Map<string, TaskQueryResult>()
        const nf4Rows = results[1].status === 'fulfilled' ? results[1].value : new Map<string, TaskQueryResult>()
        const yt6Rows = results[2].status === 'fulfilled' ? results[2].value : new Map<string, TaskQueryResult>()
        const nf6Rows = results[3].status === 'fulfilled' ? results[3].value : new Map<string, TaskQueryResult>()

        const uuids = new Set<string>([
          ...yt4Rows.keys(),
          ...nf4Rows.keys(),
          ...yt6Rows.keys(),
          ...nf6Rows.keys(),
        ])

        const baseMap = new Map<string, StreamUnlockView[]>()
        for (const uuid of uuids) {
          const views: StreamUnlockView[] = []
          const yt4 = yt4Rows.get(uuid)
          const nf4 = nf4Rows.get(uuid)
          const yt6 = yt6Rows.get(uuid)
          const nf6 = nf6Rows.get(uuid)

          if (yt4) {
            const view = parseTaskRow('stream_unlock_youtube_ipv4', yt4)
            if (view) views.push(view)
          }
          if (nf4) {
            const view = parseTaskRow('stream_unlock_netflix_ipv4', nf4)
            if (view) views.push(view)
          }
          if (yt6) {
            const view = parseTaskRow('stream_unlock_youtube_ipv6', yt6)
            if (view) views.push(view)
          }
          if (nf6) {
            const view = parseTaskRow('stream_unlock_netflix_ipv6', nf6)
            if (view) views.push(view)
          }

          if (views.length) mergeViews(baseMap, uuid, views)
        }

        if (base && baseMap.size) {
          const prev = perBase.get(base)
          const merged = prev ? new Map(prev) : new Map<string, StreamUnlockView[]>()
          for (const [uuid, views] of baseMap) mergeViews(merged, uuid, views)
          perBase.set(base, merged)
          updated = true
        }
      }),
    )
  } finally {
    if (tempPool) {
      onTempPool?.(null)
      tempPool.close()
    }
  }

  return updated
}

export function useStreamUnlocks(
  config: SiteConfig | null,
  existingPool?: BackendPool | null,
): Map<string, StreamUnlockView[]> {
  const [map, setMap] = useState<Map<string, StreamUnlockView[]>>(new Map())

  useEffect(() => {
    const tokens: TokenWithBase[] = []
    const bases = new Set<string>()

    for (const t of config?.site_tokens ?? []) {
      const b = baseFrom(t.backend_url)
      if (!b) continue
      bases.add(b)
      tokens.push({ ...t, __base: b })
    }

    if (!bases.size) {
      setMap(new Map())
      return
    }

    let stopped = false
    let loading = false
    let lastLoadAt = 0
    let activeTempPool: BackendPool | null = null
    const lifecycleAc = new AbortController()
    const perBase = new Map<string, Map<string, StreamUnlockView[]>>()

    const load = async () => {
      if (stopped || loading || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      loading = true
      lastLoadAt = Date.now()
      const fallbackBases = new Set<string>()
      let updated = false

      try {
        await Promise.all(
          [...bases].map(async base => {
            try {
              const baseMap = new Map<string, StreamUnlockView[]>()
              const ok = await loadFromRoute(base, baseMap, lifecycleAc.signal)
              if (!ok) {
                fallbackBases.add(base)
              } else {
                perBase.set(base, baseMap)
                updated = true
              }
            } catch {
              if (!stopped) fallbackBases.add(base)
            }
          }),
        )

        if (stopped) return

        const fallbackTokens = tokens.filter(token => fallbackBases.has(token.__base))
        if (fallbackTokens.length) {
          try {
            const fbUpdated = await loadFromTaskQuery(
              fallbackTokens,
              perBase,
              existingPool,
              p => { activeTempPool = p },
            )
            if (fbUpdated) updated = true
          } catch {
            // task_query fallback 失败时保留已有 route/缓存数据
          }
        }

        if (!stopped && updated) {
          const merged = new Map<string, StreamUnlockView[]>()
          for (const baseMap of perBase.values()) {
            for (const [uuid, views] of baseMap) mergeViews(merged, uuid, views)
          }
          for (const [uuid, views] of merged) merged.set(uuid, filterDeadIpv6(views))

          setMap(prev => {
            let changed = prev.size !== merged.size
            const next = new Map<string, StreamUnlockView[]>()
            for (const [uuid, views] of merged) {
              const prevViews = prev.get(uuid)
              if (viewsEqual(prevViews, views)) {
                next.set(uuid, prevViews!)
              } else {
                changed = true
                next.set(uuid, views)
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
      if (document.visibilityState === 'visible' && Date.now() - lastLoadAt >= 10_000) {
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
      activeTempPool?.close()
      activeTempPool = null
    }
  }, [config, existingPool])

  return map
}
