import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackendPool, type PoolConnectionState, type PoolEntry } from '../api/pool'
import { dynamicSummaryMulti, kvGetMulti, listAgentUuids, staticDataMulti } from '../api/methods'
import { isOnline } from '../utils/status'
import type { DynamicSummary, HistorySample, Node, NodeMeta, SiteConfig } from '../types'

type Agent = Pick<Node, 'uuid' | 'source' | 'sourceId' | 'meta' | 'static'>

export interface BackendError {
  source: string
  error: unknown
}

const STATIC_FIELDS = ['cpu', 'system']
const DYNAMIC_FIELDS = [
  'cpu_usage',
  'used_memory',
  'total_memory',
  'available_memory',
  'used_swap',
  'total_swap',
  'total_space',
  'available_space',
  'read_speed',
  'write_speed',
  'receive_speed',
  'transmit_speed',
  'total_received',
  'total_transmitted',
  'load_one',
  'load_five',
  'load_fifteen',
  'uptime',
  'boot_time',
  'process_count',
  'tcp_connections',
  'udp_connections',
]
const META_KEYS = [
  'metadata_name',
  'metadata_region',
  'metadata_tags',
  'metadata_hidden',
  'metadata_virtualization',
  'metadata_latitude',
  'metadata_longitude',
  'metadata_order',
  'metadata_price',
  'metadata_price_unit',
  'metadata_price_cycle',
  'metadata_expire_time',
]
const DYN_INTERVAL_MS = 2000
const CLOCK_INTERVAL_MS = 5000
const RESUME_GRACE_CAP_MS = 6000
const HISTORY_LIMIT = 60
const EMPTY_HISTORY: HistorySample[] = []

function emptyMeta(): NodeMeta {
  return {
    name: '',
    region: '',
    tags: [],
    hidden: false,
    virtualization: '',
    lat: null,
    lng: null,
    order: 0,
    price: 0,
    priceUnit: '$',
    priceCycle: 30,
    expireTime: '',
  }
}

function blankAgent(uuid: string, source: string, sourceId: string): Agent {
  return { uuid, source, sourceId, meta: emptyMeta(), static: {} }
}

function toFiniteNum(v: unknown): number {
  if (v == null) return NaN
  if (typeof v === 'string' && v.trim() === '') return NaN
  return Number(v)
}

function finiteNonNeg(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

function toMetaBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    return s === 'true' || s === '1'
  }
  return false
}

function parseMeta(raw: Record<string, unknown>): NodeMeta {
  const lat = toFiniteNum(raw.metadata_latitude)
  const lng = toFiniteNum(raw.metadata_longitude)
  const order = toFiniteNum(raw.metadata_order)
  const price = toFiniteNum(raw.metadata_price)
  const hasCycle = raw.metadata_price_cycle != null && String(raw.metadata_price_cycle).trim() !== ''
  const cycle = toFiniteNum(raw.metadata_price_cycle)
  const priceCycle = hasCycle && Number.isFinite(cycle) ? (cycle <= 0 ? 0 : cycle) : 30
  const tags = Array.isArray(raw.metadata_tags)
    ? [...new Set(raw.metadata_tags.map(t => String(t ?? '').trim()).filter(Boolean))]
    : []
  return {
    name: raw.metadata_name ? String(raw.metadata_name) : '',
    region: raw.metadata_region ? String(raw.metadata_region) : '',
    tags,
    hidden: toMetaBool(raw.metadata_hidden),
    virtualization: raw.metadata_virtualization ? String(raw.metadata_virtualization) : '',
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    order: Number.isFinite(order) ? order : 0,
    price: Number.isFinite(price) ? price : 0,
    priceUnit: raw.metadata_price_unit ? String(raw.metadata_price_unit) : '$',
    priceCycle,
    expireTime: raw.metadata_expire_time ? String(raw.metadata_expire_time) : '',
  }
}

function sampleFrom(row: DynamicSummary): HistorySample | null {
  if (typeof row.timestamp !== 'number' || !Number.isFinite(row.timestamp) || row.timestamp <= 0) {
    return null
  }
  const cpu = finiteNonNeg(row.cpu_usage)
  const memTotal = finiteNonNeg(row.total_memory) ?? 0
  const memUsed = finiteNonNeg(row.used_memory)
  const diskTotal = finiteNonNeg(row.total_space) ?? 0
  const diskAvail = finiteNonNeg(row.available_space)
  const netIn = finiteNonNeg(row.receive_speed) ?? 0
  const netOut = finiteNonNeg(row.transmit_speed) ?? 0
  return {
    t: row.timestamp,
    cpu: cpu != null ? Math.min(100, cpu) : null,
    mem: memTotal > 0 && memUsed != null ? Math.min(100, (memUsed / memTotal) * 100) : null,
    disk:
      diskTotal > 0 && diskAvail != null
        ? Math.min(100, (Math.max(0, diskTotal - diskAvail) / diskTotal) * 100)
        : null,
    netIn,
    netOut,
  }
}

function isDynSame(a: DynamicSummary | undefined, b: DynamicSummary): boolean {
  if (!a) return false
  return (
    a.timestamp === b.timestamp &&
    a.cpu_usage === b.cpu_usage &&
    a.used_memory === b.used_memory &&
    a.available_space === b.available_space &&
    a.receive_speed === b.receive_speed &&
    a.transmit_speed === b.transmit_speed &&
    a.uptime === b.uptime &&
    a.load_one === b.load_one &&
    a.tcp_connections === b.tcp_connections &&
    a.udp_connections === b.udp_connections
  )
}

export function useNodes(config: SiteConfig | null) {
  const [agents, setAgents] = useState<Map<string, Agent>>(new Map())
  const [live, setLive] = useState<Map<string, DynamicSummary>>(new Map())
  const [history, setHistory] = useState<Map<string, HistorySample[]>>(new Map())
  const [errors, setErrors] = useState<BackendError[]>([])
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [pool, setPool] = useState<BackendPool | null>(null)
  const [connectionState, setConnectionState] = useState<PoolConnectionState>('connecting')
  const [retryNonce, setRetryNonce] = useState(0)
  const prevNodesRef = useRef<Map<string, Node>>(new Map())

  const retry = useCallback(() => {
    setRetryNonce(n => n + 1)
  }, [])

  useEffect(() => {
    setAgents(new Map())
    setLive(new Map())
    setHistory(new Map())
    setErrors([])
    prevNodesRef.current = new Map()

    if (!config?.site_tokens?.length) {
      setPool(null)
      setConnectionState('connecting')
      setLoading(false)
      return
    }
    setLoading(true)

    let disposed = false
    let bootstrapped = false

    const nextPool = new BackendPool(config.site_tokens)
    setPool(nextPool)
    setConnectionState(nextPool.getConnectionState())
    const unsubState = nextPool.subscribeState(state => {
      if (!disposed) setConnectionState(state)
    })

    // 每个后端的节点列表(undefined 表示尚未成功拉取过)、UUID 归属表、并发锁与错误表
    const sourceUuids = new Map<string, string[]>()
    const uuidOwner = new Map<string, string>()
    const inFlight = new Set<string>()
    const errorMap = new Map<string, BackendError>()

    const syncErrors = () => {
      if (disposed) return
      const next = [...errorMap.values()]
      setErrors(prev => {
        if (
          prev.length === next.length &&
          prev.every((e, i) => e.source === next[i].source && e.error === next[i].error)
        ) {
          return prev
        }
        return next
      })
    }

    const fetchMetaStaticData = async (entry: PoolEntry, uuids: string[]) => {
      const result = new Map<string, Agent>()
      if (!uuids.length || disposed) return result
      const kvItems = uuids.flatMap(u => META_KEYS.map(k => ({ namespace: u, key: k })))
      const [meta, stat] = await Promise.allSettled([
        kvGetMulti(entry.client, kvItems),
        staticDataMulti(entry.client, uuids, STATIC_FIELDS),
      ])
      if (disposed) return result

      for (const uuid of uuids) result.set(uuid, blankAgent(uuid, entry.name, entry.id))

      if (meta.status === 'fulfilled' && Array.isArray(meta.value)) {
        const grouped = new Map<string, Record<string, unknown>>()
        for (const row of meta.value) {
          if (!row || row.value == null) continue
          let bucket = grouped.get(row.namespace)
          if (!bucket) grouped.set(row.namespace, (bucket = {}))
          bucket[row.key] = row.value
        }
        for (const uuid of uuids) {
          const cur = result.get(uuid)!
          result.set(uuid, { ...cur, meta: parseMeta(grouped.get(uuid) ?? {}) })
        }
      }

      if (stat.status === 'fulfilled' && Array.isArray(stat.value)) {
        for (const row of stat.value) {
          if (!row?.uuid) continue
          const cur = result.get(row.uuid)
          if (cur) result.set(row.uuid, { ...cur, static: row })
        }
      }
      return result
    }

    const commitDynamicRows = (rows: DynamicSummary[]) => {
      if (!rows.length || disposed) return

      setLive(prev => {
        let changed = false
        let next = prev
        for (const row of rows) {
          if (!row?.uuid) continue
          if (isDynSame(prev.get(row.uuid), row)) continue
          if (!changed) {
            next = new Map(prev)
            changed = true
          }
          next.set(row.uuid, row)
        }
        return next
      })

      setHistory(prev => {
        let changed = false
        let next = prev
        for (const row of rows) {
          if (!row?.uuid) continue
          const sample = sampleFrom(row)
          if (!sample) continue
          const arr = (changed ? next : prev).get(row.uuid) || EMPTY_HISTORY
          const last = arr[arr.length - 1]
          // 去重:同一 timestamp 不重复追加;时间戳回退(后端时钟漂移)也跳过
          if (last && last.t >= sample.t) continue
          if (!changed) {
            next = new Map(prev)
            changed = true
          }
          next.set(row.uuid, arr.concat(sample).slice(-HISTORY_LIMIT))
        }
        return next
      })
    }

    const claimUuids = (entry: PoolEntry, rawUuids: string[]): string[] => {
      const owned: string[] = []
      for (const u of rawUuids) {
        if (!u) continue
        const owner = uuidOwner.get(u)
        if (!owner || owner === entry.id) {
          uuidOwner.set(u, entry.id)
          owned.push(u)
        }
      }
      sourceUuids.set(entry.id, owned)
      return owned
    }

    const pollEntry = async (entry: PoolEntry) => {
      if (disposed || inFlight.has(entry.id)) return
      inFlight.add(entry.id)
      try {
        let uuids = sourceUuids.get(entry.id)

        // 启动时没连上的后端:重试拉取节点列表;原子准备好 meta/static + 首次 dynamic 后一次性写入,避免上线误报抖动
        if (uuids === undefined) {
          const fresh = await listAgentUuids(entry.client)
          if (disposed) return
          const owned = claimUuids(entry, Array.isArray(fresh) ? fresh : [])
          if (errorMap.delete(entry.id)) syncErrors()
          if (!owned.length) return

          const [hydrated, dynRes] = await Promise.all([
            fetchMetaStaticData(entry, owned),
            dynamicSummaryMulti(entry.client, owned, DYNAMIC_FIELDS).catch(() => [] as DynamicSummary[]),
          ])
          if (disposed) return

          setAgents(prev => {
            const next = new Map(prev)
            for (const [uuid, agent] of hydrated) next.set(uuid, agent)
            return next
          })
          const validRows = (Array.isArray(dynRes) ? dynRes : []).filter(r => r?.uuid && uuidOwner.get(r.uuid) === entry.id)
          commitDynamicRows(validRows)
          return
        }

        if (!uuids.length) return

        const rows = await dynamicSummaryMulti(entry.client, uuids, DYNAMIC_FIELDS)
        if (disposed) return
        if (errorMap.delete(entry.id)) syncErrors()
        const validRows = (Array.isArray(rows) ? rows : []).filter(r => r?.uuid && uuidOwner.get(r.uuid) === entry.id)
        commitDynamicRows(validRows)
      } catch (err) {
        if (disposed) return
        errorMap.set(entry.id, { source: entry.name, error: err })
        syncErrors()
      } finally {
        inFlight.delete(entry.id)
      }
    }

    const pollAll = () => Promise.allSettled(nextPool.entries.map(pollEntry))

    let dynTimer: ReturnType<typeof setInterval> | null = null
    let clockTimer: ReturnType<typeof setInterval> | null = null
    let resumeGraceTimer: ReturnType<typeof setTimeout> | null = null

    const clearResumeGrace = () => {
      if (resumeGraceTimer != null) {
        clearTimeout(resumeGraceTimer)
        resumeGraceTimer = null
      }
    }

    const startClock = () => {
      if (disposed) return
      clearResumeGrace()
      if (clockTimer == null) {
        clockTimer = setInterval(() => setNow(Date.now()), CLOCK_INTERVAL_MS)
      }
    }

    const startTimers = () => {
      if (disposed) return
      if (bootstrapped && dynTimer == null) dynTimer = setInterval(pollAll, DYN_INTERVAL_MS)
      startClock()
    }

    const stopTimers = () => {
      clearResumeGrace()
      if (dynTimer != null) { clearInterval(dynTimer); dynTimer = null }
      if (clockTimer != null) { clearInterval(clockTimer); clockTimer = null }
    }

    const bootstrap = async () => {
      const settled = await Promise.allSettled(
        nextPool.entries.map(entry => listAgentUuids(entry.client).then(rows => ({ entry, rows }))),
      )
      if (disposed) return

      const seed = new Map<string, Agent>()
      settled.forEach((r, i) => {
        const entry = nextPool.entries[i]
        if (r.status === 'fulfilled') {
          const owned = claimUuids(entry, Array.isArray(r.value.rows) ? r.value.rows : [])
          for (const uuid of owned) seed.set(uuid, blankAgent(uuid, entry.name, entry.id))
        } else {
          errorMap.set(entry.id, { source: entry.name, error: r.reason })
        }
      })
      syncErrors()

      // 并行预取 meta/static 与首次 dynamic，减少骨架到数据的闪烁
      const hydratedList = await Promise.all(
        nextPool.entries.map(async e => {
          const owned = sourceUuids.get(e.id) || []
          if (!owned.length) return { hydrated: new Map<string, Agent>(), rows: [] as DynamicSummary[] }
          const [hydrated, rows] = await Promise.all([
            fetchMetaStaticData(e, owned),
            dynamicSummaryMulti(e.client, owned, DYNAMIC_FIELDS).catch(err => {
              errorMap.set(e.id, { source: e.name, error: err })
              return [] as DynamicSummary[]
            }),
          ])
          return { hydrated, rows: Array.isArray(rows) ? rows : [] }
        }),
      )
      if (disposed) return

      const mergedAgents = new Map(seed)
      const initialRows: DynamicSummary[] = []
      for (const item of hydratedList) {
        for (const [uuid, agent] of item.hydrated) mergedAgents.set(uuid, agent)
        for (const row of item.rows) initialRows.push(row)
      }

      syncErrors()
      setAgents(mergedAgents)
      commitDynamicRows(initialRows)
      setNow(Date.now())
      bootstrapped = true
      setLoading(false)
      if (document.visibilityState === 'visible') startTimers()
    }

    bootstrap().catch((e: unknown) => {
      if (disposed) return
      errorMap.set('*', { source: '*', error: e })
      syncErrors()
      bootstrapped = true
      setLoading(false)
      if (document.visibilityState === 'visible') startTimers()
    })

    // 后台标签页暂停轮询;切回前台先刷新一次数据再重启在线判断时钟,避免休眠唤醒误报离线风暴
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (bootstrapped) {
          if (dynTimer == null) dynTimer = setInterval(pollAll, DYN_INTERVAL_MS)
          let clockResumed = false
          const resumeClock = () => {
            if (clockResumed || disposed || document.visibilityState !== 'visible') return
            clockResumed = true
            setNow(Date.now())
            startClock()
          }
          clearResumeGrace()
          resumeGraceTimer = setTimeout(resumeClock, RESUME_GRACE_CAP_MS)
          pollAll().finally(resumeClock)
        } else {
          startClock()
        }
      } else {
        stopTimers()
      }
    }
    document.addEventListener('visibilitychange', onVisible)

    if (document.visibilityState === 'visible') startClock()

    return () => {
      disposed = true
      stopTimers()
      unsubState()
      document.removeEventListener('visibilitychange', onVisible)
      setPool(null)
      nextPool.close()
    }
  }, [config, retryNonce])

  const nodes = useMemo(() => {
    const prevMap = prevNodesRef.current
    const out = new Map<string, Node>()
    let anyChanged = prevMap.size !== agents.size

    for (const [uuid, a] of agents) {
      const dyn = live.get(uuid) || null
      const hist = history.get(uuid) || EMPTY_HISTORY
      const online = isOnline(dyn?.timestamp, now)
      const prev = prevMap.get(uuid)
      if (
        prev &&
        prev.meta === a.meta &&
        prev.static === a.static &&
        prev.source === a.source &&
        prev.sourceId === a.sourceId &&
        prev.dynamic === dyn &&
        prev.history === hist &&
        prev.online === online
      ) {
        out.set(uuid, prev)
      } else {
        anyChanged = true
        out.set(uuid, {
          ...a,
          dynamic: dyn,
          history: hist,
          online,
        })
      }
    }

    if (!anyChanged) return prevMap
    prevNodesRef.current = out
    return out
  }, [agents, live, history, now])

  return { nodes, errors, loading, pool, now, connectionState, retry }
}
