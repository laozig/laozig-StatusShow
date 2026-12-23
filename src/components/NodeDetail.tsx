import { memo, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy } from 'lucide-react'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Flag } from './Flag'
import { StatusDot } from './StatusDot'
import { useToast } from './Toast'
import { bytes, pct, relativeAge, uptime } from '../utils/format'
import { deriveUsage, displayName, distroLogo, osLabel, virtLabel } from '../utils/derive'
import { cycleProgress, hasCost, remainingDays, remainingValue } from '../utils/cost'
import { normalizeCurrency, formatMoney } from '../utils/currency'
import { cn, strokeColor } from '../utils/cn'
import { lockBodyScroll } from '../utils/scrollLock'
import { useEscapeHandler } from '../utils/modalStack'
import { useAppearance } from '../hooks/useAppearance'
import {
  buildLatencyChart,
  buildMonotonePath,
  computeLatencyStats,
  formatLatencyAxisTime,
  latencyQuality,
  latencyYDomain,
  niceYTicks,
  seriesColor,
  type ChartPoint,
  type ChartSeries,
  type LatencyStats,
} from '../utils/latency'
import { streamUnlockToneClass, type StreamUnlockView } from '../hooks/useStreamUnlocks'
import { useNodeLatency } from '../hooks/useNodeLatency'
import type { BackendPool } from '../api/pool'
import type { HistorySample, LatencyType, Node, NodeMeta } from '../types'

const LATENCY_RANGES = [
  { label: '30 分钟', short: '30分', ms: 30 * 60 * 1000 },
  { label: '1 小时', short: '1时', ms: 60 * 60 * 1000 },
  { label: '6 小时', short: '6时', ms: 6 * 60 * 60 * 1000 },
  { label: '24 小时', short: '24时', ms: 24 * 60 * 60 * 1000 },
]

interface Props {
  node: Node | null
  onClose: () => void
  showSource?: boolean
  pool: BackendPool | null
  unlocks?: StreamUnlockView[]
}

export function NodeDetail({ node, onClose, showSource, pool, unlocks = [] }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const { addToast } = useToast()
  const appearance = useAppearance()
  const isLight = appearance.resolvedMode === 'light'

  // 三个延迟图共享的「来源列表」与「来源→颜色」映射,保证同一来源跨图同色且跟随明暗模式对比度
  const [seriesNames, setSeriesNames] = useState<string[]>([])
  const nodeUuid = node?.uuid ?? null

  useEffect(() => {
    setSeriesNames([])
  }, [nodeUuid])

  const registerSeries = useCallback((names: string[]) => {
    setSeriesNames(prev => {
      const set = new Set(prev)
      let added = false
      for (const n of names) {
        if (!set.has(n)) {
          set.add(n)
          added = true
        }
      }
      if (!added) return prev
      return [...set].sort((a, b) => a.localeCompare(b))
    })
  }, [])

  const seriesColors = useMemo(() => {
    const next = new Map<string, string>()
    seriesNames.forEach((n, i) => next.set(n, seriesColor(i, isLight)))
    return next
  }, [seriesNames, isLight])

  useEscapeHandler(onClose, nodeUuid != null)

  useEffect(() => {
    if (nodeUuid == null) return
    return lockBodyScroll()
  }, [nodeUuid])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || nodeUuid == null) return
    const check = () => {
      const h = headerRef.current?.offsetHeight ?? 60
      setStuck(el.scrollTop > h)
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    return () => el.removeEventListener('scroll', check)
  }, [nodeUuid])

  const copyText = useCallback(
    async (key: string, label: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        setCopiedKey(key)
        addToast({ type: 'info', title: `已复制${label}`, message: text })
        window.setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 1500)
      } catch {
        addToast({ type: 'warning', title: '复制失败', message: '请手动选中复制' })
      }
    },
    [addToast],
  )

  if (!node) return null

  const u = deriveUsage(node)
  const d = node.dynamic
  const s = node.static?.system
  const cpu = node.static?.cpu
  const tags = node.meta?.tags ?? []
  const virt = virtLabel(node)
  const logo = distroLogo(node)
  const swap =
    d?.total_swap != null &&
    d.total_swap > 0 &&
    d.used_swap != null &&
    Number.isFinite(d.used_swap) &&
    Number.isFinite(d.total_swap)
      ? Math.min(100, Math.max(0, (d.used_swap / d.total_swap) * 100))
      : undefined
  const loadAvg =
    d?.load_one != null &&
    d?.load_five != null &&
    d?.load_fifteen != null &&
    Number.isFinite(d.load_one) &&
    Number.isFinite(d.load_five) &&
    Number.isFinite(d.load_fifteen)
      ? `${d.load_one.toFixed(2)} / ${d.load_five.toFixed(2)} / ${d.load_fifteen.toFixed(2)}`
      : null
  const history = node.history || []
  const nodeName = displayName(node)

  return (
    <div
      ref={scrollRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${nodeName} 节点详情`}
      className="fixed inset-0 z-50 bg-background overflow-y-auto animate-in fade-in duration-150"
    >
      <div
        ref={headerRef}
        className={`sticky top-0 z-10 transition-[background-color,backdrop-filter,border-color] duration-200 ${
          stuck
            ? 'border-b border-border/40 backdrop-blur bg-background/80'
            : 'border-b border-transparent'
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-2 sm:gap-3">
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="返回" className="shrink-0">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <StatusDot online={node.online} />
          {logo && (
            <img src={logo} alt="" className="w-5 h-5 shrink-0 object-contain" loading="lazy" />
          )}
          <span className="font-semibold truncate flex-1 min-w-0 sm:flex-initial">{nodeName}</span>
          <Flag code={node.meta?.region} className="shrink-0" />
          <button
            type="button"
            onClick={() => copyText('uuid', '节点 UUID', node.uuid)}
            title="点击复制 UUID"
            className="hidden md:inline-flex items-center gap-1 max-w-[200px] truncate text-xs font-mono text-muted-foreground hover:text-foreground transition-colors rounded px-1.5 py-0.5 hover:bg-muted/60"
          >
            <span className="truncate">{node.uuid}</span>
            {copiedKey === 'uuid' ? (
              <Check className="h-3 w-3 text-emerald-500 shrink-0" />
            ) : (
              <Copy className="h-3 w-3 opacity-60 shrink-0" />
            )}
          </button>
          <div className="ml-auto flex flex-wrap gap-1.5 shrink-0">
            {node.meta?.region && <Badge variant="secondary">{node.meta.region}</Badge>}
            {showSource && (
              <Badge variant="secondary" className="hidden sm:inline-flex">
                {node.source}
              </Badge>
            )}
            {virt && <Badge variant="secondary">{virt}</Badge>}
            {tags.map(t => (
              <Badge key={t} variant="outline">
                {t}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <Section title="资源">
          <div className="flex flex-wrap justify-around gap-4 sm:gap-6">
            <Ring label="CPU" value={u.cpu} sub={loadAvg ?? undefined} />
            <Ring
              label="内存"
              value={u.mem}
              sub={u.memTotal ? `${bytes(u.memUsed)} / ${bytes(u.memTotal)}` : undefined}
            />
            <Ring
              label="磁盘"
              value={u.disk}
              sub={u.diskTotal ? `${bytes(u.diskUsed)} / ${bytes(u.diskTotal)}` : undefined}
            />
            {swap != null && (
              <Ring
                label="Swap"
                value={swap}
                sub={`${bytes(d?.used_swap)} / ${bytes(d?.total_swap)}`}
              />
            )}
          </div>
        </Section>

        {history.length > 1 && (() => {
          const spanSec = Math.round((history[history.length - 1].t - history[0].t) / 1000)
          const historyTitle =
            spanSec <= 0
              ? '近期趋势'
              : spanSec >= 120
                ? `近 ${Math.round(spanSec / 60)} 分钟趋势`
                : `近 ${spanSec} 秒趋势`
          return (
            <Section title={historyTitle}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Spark
                  data={history}
                  dataKey="cpu"
                  label="CPU %"
                  stroke={isLight ? '#2563eb' : '#3b82f6'}
                  domain={[0, 100]}
                  format={pct}
                />
                <Spark
                  data={history}
                  dataKey="mem"
                  label="内存 %"
                  stroke={isLight ? '#059669' : '#10b981'}
                  domain={[0, 100]}
                  format={pct}
                />
                <Spark
                  data={history}
                  dataKey="netIn"
                  label="下行"
                  stroke={isLight ? '#7c3aed' : '#8b5cf6'}
                  format={v => `${bytes(v)}/s`}
                />
                <Spark
                  data={history}
                  dataKey="netOut"
                  label="上行"
                  stroke={isLight ? '#d97706' : '#f59e0b'}
                  format={v => `${bytes(v)}/s`}
                />
              </div>
            </Section>
          )
        })()}

        <LatencyBlock
          title="TCP Ping"
          type="tcp_ping"
          pool={pool}
          source={node.source ?? null}
          sourceId={node.sourceId ?? null}
          uuid={node.uuid}
          colorMap={seriesColors}
          onSeries={registerSeries}
          isLight={isLight}
        />
        <LatencyBlock
          title="Ping"
          type="ping"
          pool={pool}
          source={node.source ?? null}
          sourceId={node.sourceId ?? null}
          uuid={node.uuid}
          colorMap={seriesColors}
          onSeries={registerSeries}
          isLight={isLight}
        />
        <LatencyBlock
          title="HTTP Ping"
          type="http_ping"
          pool={pool}
          source={node.source ?? null}
          sourceId={node.sourceId ?? null}
          uuid={node.uuid}
          colorMap={seriesColors}
          onSeries={registerSeries}
          isLight={isLight}
          hideWhenEmpty
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          <Section title="系统">
            <KV
              k="主机名"
              v={s?.system_host_name}
              onCopy={s?.system_host_name ? () => copyText('host', '主机名', s.system_host_name!) : undefined}
              copied={copiedKey === 'host'}
            />
            <KV
              k="UUID"
              v={node.uuid}
              onCopy={() => copyText('uuid-kv', '节点 UUID', node.uuid)}
              copied={copiedKey === 'uuid-kv'}
            />
            <KV k="操作系统" v={osLabel(node)} />
            <KV k="内核" v={s?.system_kernel || s?.system_kernel_version} />
            <KV k="CPU 架构" v={s?.arch || s?.cpu_arch} />
            <KV k="虚拟化" v={virt} />
            <KV k="CPU 型号" v={cpu?.brand || cpu?.per_core?.[0]?.brand} />
            <KV
              k="核心"
              v={
                cpu?.physical_cores != null && cpu.physical_cores > 0 && cpu?.logical_cores != null && cpu.logical_cores > 0
                  ? `${cpu.physical_cores} 物理 / ${cpu.logical_cores} 逻辑`
                  : cpu?.physical_cores != null && cpu.physical_cores > 0
                    ? `${cpu.physical_cores} 核`
                    : cpu?.logical_cores != null && cpu.logical_cores > 0
                      ? `${cpu.logical_cores} 逻辑核`
                      : cpu?.per_core?.length
                        ? `${cpu.per_core.length} 核`
                        : null
              }
            />
          </Section>

          <Section title="网络与负载">
            <KV k="累计接收" v={d?.total_received != null ? bytes(d.total_received) : null} />
            <KV k="累计发送" v={d?.total_transmitted != null ? bytes(d.total_transmitted) : null} />
            <KV k="磁盘读" v={d?.read_speed != null ? `${bytes(d.read_speed)}/s` : null} />
            <KV k="磁盘写" v={d?.write_speed != null ? `${bytes(d.write_speed)}/s` : null} />
            <KV k="进程数" v={d?.process_count} />
            <KV
              k="TCP / UDP"
              v={
                d?.tcp_connections != null || d?.udp_connections != null
                  ? `${d?.tcp_connections ?? '—'} / ${d?.udp_connections ?? '—'}`
                  : null
              }
            />
            <KV k="运行时长" v={uptime(d?.uptime)} />
            <KV k="数据更新" v={relativeAge(d?.timestamp)} />
          </Section>

          {hasCost(node.meta) && <CostSection meta={node.meta} />}

          {unlocks.length > 0 && (
            <Section title="流媒体解锁">
              <div className="space-y-2">
                {unlocks.map(item => (
                  <div key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm py-1.5">
                    <span className="text-muted-foreground min-w-[104px] shrink-0">{item.label}</span>
                    <Badge variant="outline" className={streamUnlockToneClass(item.status, item.message)}>
                      {item.status}
                    </Badge>
                    {item.region && <span className="font-mono shrink-0">{item.region}</span>}
                    {item.message && (
                      <span className="text-muted-foreground text-xs sm:text-sm truncate min-w-0 flex-1">
                        {item.message}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="text-xs uppercase tracking-wide text-muted-foreground mb-3">{title}</div>
      {children}
    </Card>
  )
}

function KV({
  k,
  v,
  onCopy,
  copied,
}: {
  k: string
  v: ReactNode
  onCopy?: () => void
  copied?: boolean
}) {
  if (v == null || v === '') return null
  return (
    <div className="flex items-center justify-between gap-3 text-sm py-1 min-w-0">
      <span className="text-muted-foreground shrink-0">{k}</span>
      {onCopy ? (
        <button
          type="button"
          onClick={onCopy}
          title="点击复制"
          className="inline-flex items-center gap-1.5 font-mono text-right truncate min-w-0 hover:text-primary transition-colors"
        >
          <span className="truncate">{v}</span>
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500 shrink-0" />
          ) : (
            <Copy className="h-3 w-3 opacity-50 shrink-0" />
          )}
        </button>
      ) : (
        <span className="font-mono text-right truncate min-w-0">{v}</span>
      )}
    </div>
  )
}

function Ring({ label, value, sub }: { label: string; value?: number; sub?: string }) {
  const r = 40
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value ?? 0))
  const hasValue = Number.isFinite(value)

  return (
    <div className="flex flex-col items-center gap-2 min-w-0">
      <div className="relative w-24 h-24 sm:w-28 sm:h-28">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle
            cx="50" cy="50" r={r}
            fill="none" strokeWidth={8}
            className="stroke-secondary"
          />
          {hasValue && (
            <circle
              cx="50" cy="50" r={r}
              fill="none" strokeWidth={8}
              className={strokeColor(value)}
              strokeDasharray={c}
              strokeDashoffset={c - (c * v) / 100}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 400ms ease' }}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-base sm:text-lg font-semibold">
          {pct(value)}
        </div>
      </div>
      <div className="text-sm font-medium">{label}</div>
      {sub && (
        <div className="text-xs font-mono text-muted-foreground truncate max-w-full" title={sub}>
          {sub}
        </div>
      )}
    </div>
  )
}

interface SparkProps {
  data: HistorySample[]
  dataKey: keyof HistorySample
  label: string
  stroke: string
  domain?: [number, number]
  format: (v: number) => string
}

// 轻量纯 SVG 趋势图: 替代 4 个 Recharts ResponsiveContainer, 2s 轮询零 ResizeObserver / SVG diff 开销
const Spark = memo(function Spark({ data, dataKey, label, stroke, domain, format }: SparkProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const gid = `g-${useId().replace(/:/g, '')}`

  const { points, linePath, areaPath, last } = useMemo(() => {
    const valid: { idx: number; t: number; v: number }[] = []
    for (let i = 0; i < data.length; i++) {
      const v = data[i]?.[dataKey]
      if (typeof v === 'number' && Number.isFinite(v)) {
        valid.push({ idx: i, t: data[i].t, v })
      }
    }
    if (valid.length === 0) {
      return { points: [] as { x: number; y: number; t: number; v: number }[], linePath: '', areaPath: '', last: null as number | null }
    }
    const minVal = domain ? domain[0] : Math.min(...valid.map(p => p.v))
    const rawMax = domain ? domain[1] : Math.max(...valid.map(p => p.v))
    const maxVal = rawMax > minVal ? rawMax : minVal + 1
    const span = Math.max(1, data.length - 1)
    const W = 200
    const H = 64
    const padY = 4

    const pts = valid.map(p => ({
      x: (p.idx / span) * W,
      y: H - padY - ((Math.max(minVal, Math.min(maxVal, p.v)) - minVal) / (maxVal - minVal)) * (H - padY * 2),
      t: p.t,
      v: p.v,
    }))
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    const area =
      pts.length >= 2
        ? `${line} L${pts[pts.length - 1].x.toFixed(1)},${H} L${pts[0].x.toFixed(1)},${H} Z`
        : ''
    return { points: pts, linePath: line, areaPath: area, last: valid[valid.length - 1].v }
  }, [data, dataKey, domain])

  const hovered = hoverIdx != null && points[hoverIdx] ? points[hoverIdx] : null
  const displayVal = hovered ? hovered.v : last

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!points.length) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const fx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * 200
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < points.length; i++) {
      const d = Math.abs(points[i].x - fx)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    setHoverIdx(best)
  }

  return (
    <div className="rounded-md border bg-card/50 p-3">
      <div className="flex justify-between items-baseline gap-2 text-[11px] mb-1">
        <span className="text-muted-foreground truncate">
          {hovered ? new Date(hovered.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : label}
        </span>
        <span className="font-mono tabular-nums shrink-0" style={{ color: hovered ? stroke : undefined }}>
          {displayVal != null ? format(displayVal) : '—'}
        </span>
      </div>
      <div className="h-16">
        <svg
          viewBox="0 0 200 64"
          preserveAspectRatio="none"
          className="w-full h-full block overflow-visible"
          onMouseMove={onMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.32} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          {areaPath && <path d={areaPath} fill={`url(#${gid})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={stroke}
              strokeWidth={1.6}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {hovered && (
            <>
              <line
                x1={hovered.x}
                x2={hovered.x}
                y1={0}
                y2={64}
                stroke={stroke}
                strokeOpacity={0.35}
                strokeWidth={1}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
              <circle
                cx={hovered.x}
                cy={hovered.y}
                r={3}
                fill={stroke}
                stroke="hsl(var(--background))"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
        </svg>
      </div>
    </div>
  )
})

interface LatencyBlockProps {
  title: string
  type: LatencyType
  pool: BackendPool | null
  source: string | null
  sourceId?: string | null
  uuid: string
  colorMap: Map<string, string>
  onSeries: (names: string[]) => void
  isLight: boolean
  hideWhenEmpty?: boolean
}

const ms = (v: number) => `${v.toFixed(1)} ms`
const LATENCY_STATS_GRID =
  'sm:grid sm:items-center sm:grid-cols-[minmax(0,1fr)_96px_52px_72px_48px_44px] sm:gap-2 md:grid-cols-[minmax(0,1fr)_160px_56px_76px_52px_48px] md:gap-3 lg:grid-cols-[minmax(240px,1fr)_220px_64px_80px_56px_56px]'

/** 二分定位离 label 时间最近的时间戳 */
function nearestTs(arr: number[] | undefined, label: number): number | null {
  if (!arr || !arr.length) return null
  let lo = 0
  let hi = arr.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (arr[mid] < label) lo = mid + 1
    else hi = mid
  }
  let best = arr[lo]
  if (lo > 0 && Math.abs(arr[lo - 1] - label) < Math.abs(best - label)) best = arr[lo - 1]
  return best
}

/** 二分定位离 label 时间最近的一次采样 */
function nearestSample(
  arr: { t: number; v: number }[] | undefined,
  label: number,
): { t: number; v: number } | null {
  if (!arr || !arr.length) return null
  let lo = 0
  let hi = arr.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (arr[mid].t < label) lo = mid + 1
    else hi = mid
  }
  let best = arr[lo]
  if (lo > 0 && Math.abs(arr[lo - 1].t - label) < Math.abs(best.t - label)) best = arr[lo - 1]
  return best
}

function lastPoint(data: ReturnType<typeof buildLatencyChart>['data'], name: string): { t: number; v: number } | null {
  for (let i = data.length - 1; i >= 0; i--) {
    const v = data[i][name]
    if (typeof v === 'number') return { t: data[i].t, v }
  }
  return null
}

function lastValue(data: ReturnType<typeof buildLatencyChart>['data'], name: string): number | null {
  return lastPoint(data, name)?.v ?? null
}

const LatencyBlock = memo(function LatencyBlock({
  title,
  type,
  pool,
  source,
  sourceId,
  uuid,
  colorMap,
  onSeries,
  isLight,
  hideWhenEmpty,
}: LatencyBlockProps) {
  const uid = useId().replace(/:/g, '')
  const lossKey = `nodeget-loss-lines-${type}`
  const rangeKey = `nodeget-latency-range-${type}`
  const [rangeIdx, setRangeIdx] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(rangeKey))
      if (Number.isInteger(saved) && saved >= 0 && saved < LATENCY_RANGES.length) return saved
    } catch {
      // ignore storage failure
    }
    return 1 // 默认 1 小时,各图独立
  })
  const [showLossLines, setShowLossLines] = useState(() => {
    try {
      return localStorage.getItem(lossKey) !== '0'
    } catch {
      return true
    }
  })
  const range = LATENCY_RANGES[rangeIdx]
  const { rows, loading } = useNodeLatency(pool, source, uuid, type, range.ms, sourceId)

  const { data, series: rawSeries, lossPoints } = useMemo(
    () => buildLatencyChart(rows, type, isLight),
    [rows, type, isLight],
  )
  const rawStats = useMemo(
    () => computeLatencyStats(rows, type, isLight),
    [rows, type, isLight],
  )
  // 上报本图来源给上层,换取跨三图统一的配色
  useEffect(() => {
    if (rawSeries.length) onSeries(rawSeries.map(s => s.name))
  }, [rawSeries, onSeries])
  const series = useMemo(
    () => rawSeries.map(s => ({ ...s, color: colorMap.get(s.name) ?? s.color })),
    [rawSeries, colorMap],
  )
  const stats = useMemo(
    () => rawStats.map(s => ({ ...s, color: colorMap.get(s.name) ?? s.color })),
    [rawStats, colorMap],
  )
  const seriesGradId = useMemo(() => {
    const m = new Map<string, string>()
    series.forEach((s, i) => m.set(s.name, `lat-${uid}-${i}`))
    return m
  }, [series, uid])

  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const [fullScale, setFullScale] = useState(false)
  const [zoomRange, setZoomRange] = useState<[number, number] | null>(null)
  const [dragSel, setDragSel] = useState<{ startX: number; curX: number } | null>(null)
  const [hoveredSeries, setHoveredSeries] = useState<string | null>(null)
  const [nearSeries, setNearSeries] = useState<string | null>(null)
  const [hoverPos, setHoverPos] = useState<{ t: number; x: number; y: number } | null>(null)
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 640, h: 288 })
  const chartBoxRef = useRef<HTMLDivElement>(null)
  const empty = data.length === 0
  const hiddenBlock = Boolean(hideWhenEmpty && empty && !loading)

  // 监听图容器尺寸,用于 1:1 像素级 SVG 绘制(零文字拉伸,替代 Recharts ResponsiveContainer)
  useEffect(() => {
    const el = chartBoxRef.current
    if (!el || hiddenBlock) return
    const sync = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (w > 0 && h > 0) {
        setBoxSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }))
      }
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [hiddenBlock])

  // 切换节点时重置来源隐藏/悬停/缩放状态
  useEffect(() => {
    setHidden(new Set())
    setFullScale(false)
    setZoomRange(null)
    setDragSel(null)
    setHoveredSeries(null)
    setNearSeries(null)
    setHoverPos(null)
  }, [uuid])

  // 切换时间范围时重置缩放并持久化
  useEffect(() => {
    setZoomRange(null)
    setDragSel(null)
    try {
      localStorage.setItem(rangeKey, String(rangeIdx))
    } catch {
      // ignore storage failure
    }
  }, [rangeKey, rangeIdx])

  // 若悬停的是已隐藏来源,不参与 Y 轴聚焦,避免把 Y 轴压缩到空域 20ms
  const activeHover = hoveredSeries && !hidden.has(hoveredSeries) ? hoveredSeries : null

  const visibleSeries = useMemo(
    () => series.filter(s => !hidden.has(s.name)),
    [series, hidden],
  )
  const focusedSeries = useMemo(
    () => (activeHover ? visibleSeries.filter(s => s.name === activeHover) : visibleSeries),
    [visibleSeries, activeHover],
  )
  const single = focusedSeries.length === 1
  const viewData = useMemo(
    () => (zoomRange ? data.filter(pt => pt.t >= zoomRange[0] && pt.t <= zoomRange[1]) : data),
    [data, zoomRange],
  )
  const yd = useMemo(
    () => latencyYDomain(viewData, focusedSeries.map(s => s.name), type),
    [viewData, focusedSeries, type],
  )
  const yScale = useMemo(() => {
    const targetMax =
      fullScale && yd.max != null && yd.max > yd.cap
        ? yd.max * 1.05
        : yd.cap
    return niceYTicks(targetMax, 4)
  }, [fullScale, yd.cap, yd.max])
  const effectiveCap = yScale.top
  const yTicks = yScale.ticks

  // 显示值: 超出当前量程上限的离群点封顶,连在顶边(并在顶边绘制溢出三角标记)
  const displayData = useMemo(() => {
    const names = series.map(s => s.name)
    return data.map(pt => {
      const next: ChartPoint = { t: pt.t }
      for (const n of names) {
        const v = pt[n]
        next[n] = typeof v === 'number' ? Math.min(v, effectiveCap) : v
      }
      return next
    })
  }, [data, series, effectiveCap])

  // 各来源采样在不同毫秒戳上报,几乎从不落在同一个 t;
  // 为 tooltip 预建每来源升序序列(含丢包时间戳),hover 时二分取"该时刻最近一次事件"
  const { seriesSamples, seriesLosses } = useMemo(() => {
    const samples = new Map<string, { t: number; v: number }[]>()
    const losses = new Map<string, number[]>()
    for (const s of series) {
      samples.set(s.name, [])
      losses.set(s.name, [])
    }
    for (const pt of data) {
      for (const s of series) {
        const v = pt[s.name]
        if (typeof v === 'number') {
          samples.get(s.name)!.push({ t: pt.t, v })
        } else if (lossPoints.has(`${pt.t}-${s.name}`)) {
          losses.get(s.name)!.push(pt.t)
        }
      }
    }
    return { seriesSamples: samples, seriesLosses: losses }
  }, [data, series, lossPoints])

  // tooltip 与最近线拾取容差: 约单来源平均采样间隔的 2.5 倍
  const tolerance = useMemo(() => {
    if (data.length < 2) return 60_000
    const span = data[data.length - 1].t - data[0].t
    const perSeries = data.length / Math.max(1, series.length)
    return Math.max(20_000, (span / Math.max(1, perSeries)) * 2.5)
  }, [data, series.length])

  // 预计算每来源 spark 数据,避免 stats 行因 hover 每次重建数组
  const sparkBySeries = useMemo(() => {
    const m = new Map<string, (number | null)[]>()
    for (const s of stats) {
      m.set(
        s.name,
        data.map(d => (typeof d[s.name] === 'number' ? (d[s.name] as number) : null)),
      )
    }
    return m
  }, [data, stats])

  // 高亮目标: 表格行 hover(聚焦,改 Y 轴+填充) 优先于 图区 hover(仅高亮最近线)
  const active = activeHover ?? nearSeries
  const activeColor = active ? visibleSeries.find(s => s.name === active)?.color ?? '#94a3b8' : null
  const activeLast = active ? lastValue(data, active) : null

  const sortedVisibleSeries = useMemo(
    () =>
      [...visibleSeries].sort(
        (a, b) => (a.name === active ? 1 : 0) - (b.name === active ? 1 : 0),
      ),
    [visibleSeries, active],
  )

  const lossLineItems = useMemo(() => {
    if (!showLossLines || !lossPoints?.size) return []
    const out: { key: string; t: number; seriesName: string }[] = []
    for (const s of visibleSeries) {
      for (const pt of data) {
        if (pt[s.name] == null && lossPoints.has(`${pt.t}-${s.name}`)) {
          out.push({ key: `loss-${s.name}-${pt.t}`, t: pt.t, seriesName: s.name })
        }
      }
    }
    return out
  }, [showLossLines, visibleSeries, data, lossPoints])

  // 坐标系参数(与原 Recharts 边距保持一致)
  const PAD_L = 46
  const PAD_R = 12
  const PAD_T = 10
  const PAD_B = 26
  const plotW = Math.max(1, boxSize.w - PAD_L - PAD_R)
  const plotH = Math.max(1, boxSize.h - PAD_T - PAD_B)
  const fullTMin = data.length ? data[0].t : 0
  const fullTMax = data.length > 1 ? Math.max(data[data.length - 1].t, fullTMin + 1) : fullTMin + 1
  const tMin = zoomRange ? zoomRange[0] : fullTMin
  const tMax = zoomRange ? Math.max(zoomRange[1], zoomRange[0] + 1) : fullTMax
  const tSpan = tMax - tMin
  const xOf = useCallback((t: number) => PAD_L + ((t - tMin) / tSpan) * plotW, [tMin, tSpan, plotW])
  const yOf = useCallback((v: number) => PAD_T + (1 - Math.max(0, Math.min(v, effectiveCap)) / effectiveCap) * plotH, [effectiveCap, plotH])

  // 预计算每个可见来源的 SVG 分段曲线(断档自动断线 + Fritsch-Carlson Monotone-X)、孤立点与顶边溢出标记
  const seriesPaths = useMemo(() => {
    const m = new Map<
      string,
      { line: string; area: string; isolated: { x: number; y: number }[]; outliers: { x: number }[] }
    >()
    const baseY = PAD_T + plotH
    const gapThreshold = Math.max(tolerance * 1.2, 90_000)

    for (const s of visibleSeries) {
      const segments: { x: number; y: number }[][] = []
      const outliers: { x: number }[] = []
      let curSeg: { x: number; y: number }[] = []
      let prevT: number | null = null
      let lastOutlierX = -Infinity

      for (let i = 0; i < data.length; i++) {
        const rawV = data[i][s.name]
        const dispV = displayData[i]?.[s.name]
        if (typeof rawV === 'number' && typeof dispV === 'number') {
          const t = data[i].t
          const x = xOf(t)
          const y = yOf(dispV)
          if (prevT != null && t - prevT > gapThreshold && curSeg.length > 0) {
            segments.push(curSeg)
            curSeg = []
          }
          curSeg.push({ x, y })
          prevT = t
          if (rawV > effectiveCap && x - lastOutlierX >= 6) {
            outliers.push({ x })
            lastOutlierX = x
          }
        }
      }
      if (curSeg.length > 0) segments.push(curSeg)
      if (!segments.length) continue

      const lineParts: string[] = []
      const areaParts: string[] = []
      const isolated: { x: number; y: number }[] = []

      for (const seg of segments) {
        if (seg.length === 1) {
          isolated.push(seg[0])
          continue
        }
        const segPath = buildMonotonePath(seg)
        lineParts.push(segPath)
        areaParts.push(
          `${segPath}L${seg[seg.length - 1].x.toFixed(1)},${baseY.toFixed(1)}L${seg[0].x.toFixed(1)},${baseY.toFixed(1)}Z`,
        )
      }

      m.set(s.name, {
        line: lineParts.join(' '),
        area: areaParts.join(' '),
        isolated,
        outliers,
      })
    }
    return m
  }, [visibleSeries, data, displayData, xOf, yOf, plotH, tolerance, effectiveCap])

  // X 轴时间刻度
  const xTicks = useMemo(() => {
    if (data.length < 2) return data.length === 1 ? [data[0].t] : []
    const count = Math.max(2, Math.min(6, Math.floor(plotW / 88) + 1))
    const out: number[] = []
    for (let i = 0; i < count; i++) {
      out.push(tMin + (tSpan * i) / (count - 1))
    }
    return out
  }, [data.length, plotW, tMin, tSpan])

  // 图区 hover: 根据指针位置计算对应时刻与最近来源
  const pickAtClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = chartBoxRef.current
      if (!el || data.length === 0) return
      const rect = el.getBoundingClientRect()
      const rx = clientX - rect.left
      const ry = clientY - rect.top
      const pw = rect.width - PAD_L - PAD_R
      const ph = rect.height - PAD_T - PAD_B
      if (pw <= 0 || ph <= 0) return
      const frac = Math.max(0, Math.min(1, (rx - PAD_L) / pw))
      const t = tMin + frac * tSpan
      const my = effectiveCap * (1 - (ry - PAD_T) / ph)
      let best: string | null = null
      let bestD = Infinity
      for (const s of visibleSeries) {
        const near = nearestSample(seriesSamples.get(s.name), t)
        if (!near || Math.abs(near.t - t) > tolerance) continue
        const visVal = Math.min(near.v, effectiveCap)
        const d = Math.abs(visVal - my)
        if (d < bestD) {
          bestD = d
          best = s.name
        }
      }
      setNearSeries(prev => (prev === best ? prev : best))
      setHoverPos({ t, x: PAD_L + frac * pw, y: Math.max(PAD_T, Math.min(PAD_T + ph, ry)) })
    },
    [data.length, tMin, tSpan, effectiveCap, visibleSeries, seriesSamples, tolerance],
  )

  const handleSvgMouseDown = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (e.button !== 0 || data.length < 2) return
      const el = chartBoxRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const rx = Math.max(PAD_L, Math.min(PAD_L + plotW, e.clientX - rect.left))
      setDragSel({ startX: rx, curX: rx })
      setHoverPos(null)
    },
    [data.length, plotW],
  )

  const handleSvgMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (dragSel) {
        const el = chartBoxRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        const rx = Math.max(PAD_L, Math.min(PAD_L + plotW, e.clientX - rect.left))
        setDragSel(prev => (prev ? { ...prev, curX: rx } : null))
        return
      }
      pickAtClient(e.clientX, e.clientY)
    },
    [dragSel, plotW, pickAtClient],
  )

  const commitDragZoom = useCallback(() => {
    setDragSel(prev => {
      if (!prev) return null
      const x1 = Math.min(prev.startX, prev.curX)
      const x2 = Math.max(prev.startX, prev.curX)
      if (x2 - x1 >= 10 && plotW > 0) {
        const t1 = tMin + ((x1 - PAD_L) / plotW) * tSpan
        const t2 = tMin + ((x2 - PAD_L) / plotW) * tSpan
        if (t2 - t1 >= 10_000) {
          setZoomRange([t1, t2])
        }
      }
      return null
    })
  }, [plotW, tMin, tSpan])

  useEffect(() => {
    if (!dragSel) return
    const onUp = () => commitDragZoom()
    window.addEventListener('mouseup', onUp)
    return () => window.removeEventListener('mouseup', onUp)
  }, [dragSel, commitDragZoom])

  const handleSvgDoubleClick = useCallback(() => {
    if (zoomRange) setZoomRange(null)
  }, [zoomRange])

  const handleSvgMouseLeave = useCallback(() => {
    if (dragSel) return
    setNearSeries(null)
    setHoverPos(null)
  }, [dragSel])

  // 触屏: 容器上绑原生 touch(仅水平滑动时 preventDefault,避免劫持移动端纵向滚动)
  const pickRef = useRef(pickAtClient)
  pickRef.current = pickAtClient
  useEffect(() => {
    const el = chartBoxRef.current
    if (!el || hiddenBlock || empty) return
    let startX = 0
    let startY = 0
    let lockedAxis: 'x' | 'y' | null = null

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return
      startX = touch.clientX
      startY = touch.clientY
      lockedAxis = null
      pickRef.current(touch.clientX, touch.clientY)
    }

    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY
      if (!lockedAxis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
      }
      if (lockedAxis === 'y') return
      if (lockedAxis === 'x') e.preventDefault()
      pickRef.current(touch.clientX, touch.clientY)
    }

    const onTouchEnd = () => {
      lockedAxis = null
      setNearSeries(null)
      setHoverPos(null)
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [hiddenBlock, empty])

  const toggle = useCallback((name: string) => {
    setHidden(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }, [])

  const solo = useCallback(
    (name: string) => {
      setHidden(prev => {
        const alreadySolo = prev.size === series.length - 1 && !prev.has(name)
        if (alreadySolo) return new Set()
        const next = new Set<string>()
        for (const s of series) {
          if (s.name !== name) next.add(s.name)
        }
        return next
      })
    },
    [series],
  )

  const showAll = useCallback(() => {
    setHidden(new Set())
  }, [])

  const handleRowHover = useCallback((name: string, hover: boolean) => {
    setHoveredSeries(hover ? name : null)
  }, [])

  // 头部概览:单来源取最新值,多来源取最优来源的平均
  const primaryStat = stats.find(s => focusedSeries.some(v => v.name === s.name)) ?? stats[0]
  const singleSeries = single ? focusedSeries[0] : null
  const singleLastPt = singleSeries ? lastPoint(data, singleSeries.name) : null
  const headline = singleSeries
    ? (singleLastPt?.v ?? null)
    : (primaryStat?.avg ?? null)
  const q = latencyQuality(headline, isLight)
  const avgForRef = singleSeries ? (stats.find(s => s.name === singleSeries.name)?.avg ?? null) : null
  const lastT = singleLastPt?.t ?? null
  const chartHeadline = headline != null ? Math.min(headline, effectiveCap) : headline
  const chartAvgForRef = avgForRef != null ? Math.min(avgForRef, effectiveCap) : avgForRef

  // 静态 SVG 图层缓存：与 hoverPos 解耦，鼠标移动时无需重绘曲线、网格线与丢包标记
  const staticSvgLayer = useMemo(
    () => (
      <>
        <defs>
          {visibleSeries.map(s => {
            const isFocused = !activeHover || s.name === activeHover
            const gid = seriesGradId.get(s.name) ?? `lat-${uid}`
            return (
              <linearGradient key={s.name} id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={single && isFocused ? 0.28 : 0.14} />
                <stop offset="60%" stopColor={s.color} stopOpacity={single && isFocused ? 0.08 : 0.04} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            )
          })}
          <clipPath id={`clip-${uid}`}>
            <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {/* 水平网格线与 Y 轴刻度 */}
        {yTicks.map(v => {
          const y = yOf(v)
          return (
            <g key={v}>
              <line
                x1={PAD_L}
                x2={PAD_L + plotW}
                y1={y}
                y2={y}
                stroke="hsl(var(--muted-foreground))"
                strokeOpacity={0.12}
                strokeDasharray="2 6"
              />
              <text
                x={PAD_L - 6}
                y={y + 3}
                textAnchor="end"
                fontSize={10}
                fill="hsl(var(--muted-foreground))"
              >
                {v}ms
              </text>
            </g>
          )
        })}

        {/* X 轴时间刻度(长跨度跨日自动标注 MM-DD) */}
        {xTicks.map((t, i) => {
          const x = xOf(t)
          const anchor = i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'
          return (
            <text
              key={`${t}-${i}`}
              x={x}
              y={PAD_T + plotH + 16}
              textAnchor={anchor}
              fontSize={10}
              fill="hsl(var(--muted-foreground))"
            >
              {formatLatencyAxisTime(t, tSpan, i > 0 ? xTicks[i - 1] : undefined)}
            </text>
          )
        })}

        <g clipPath={`url(#clip-${uid})`}>
          {/* 均值参考线(单来源/聚焦时) */}
          {singleSeries && chartAvgForRef != null && avgForRef != null && (
            <g>
              <line
                x1={PAD_L}
                x2={PAD_L + plotW}
                y1={yOf(chartAvgForRef)}
                y2={yOf(chartAvgForRef)}
                stroke={singleSeries.color}
                strokeDasharray="4 4"
                strokeOpacity={0.45}
              />
              <text
                x={PAD_L + plotW - 4}
                y={Math.max(PAD_T + 11, yOf(chartAvgForRef) - 4)}
                textAnchor="end"
                fontSize={10}
                fill={singleSeries.color}
              >
                均 {avgForRef.toFixed(0)}ms
              </text>
            </g>
          )}

          {/* 丢包标记:非聚焦时用顶部短刻度+淡竖线降噪,聚焦时全高高亮 */}
          {lossLineItems.map(item => {
            const isActive = item.seriesName === active
            const dimmed = !!active && !isActive
            const lx = xOf(item.t)
            if (isActive) {
              return (
                <line
                  key={item.key}
                  x1={lx}
                  x2={lx}
                  y1={PAD_T}
                  y2={PAD_T + plotH}
                  stroke="#ef4444"
                  strokeOpacity={0.75}
                  strokeWidth={1.5}
                />
              )
            }
            return (
              <g key={item.key}>
                <line
                  x1={lx}
                  x2={lx}
                  y1={PAD_T}
                  y2={PAD_T + plotH}
                  stroke="#ef4444"
                  strokeOpacity={dimmed ? 0.04 : 0.14}
                  strokeWidth={dimmed ? 0.6 : 1}
                />
                {!dimmed && (
                  <line
                    x1={lx}
                    x2={lx}
                    y1={PAD_T}
                    y2={PAD_T + 10}
                    stroke="#ef4444"
                    strokeOpacity={0.75}
                    strokeWidth={1.5}
                  />
                )}
              </g>
            )
          })}

          {/* 延迟曲线、孤立点、顶边溢出标记与聚焦面积填充 */}
          {sortedVisibleSeries.map(s => {
            const paths = seriesPaths.get(s.name)
            if (!paths) return null
            const isActive = s.name === active
            const dimmed = !!active && !isActive
            const many = visibleSeries.length > 4
            const width = active ? (isActive ? 2.8 : 1) : single ? 2.4 : many ? 1.4 : 2
            const filled = single && s.name === activeHover
            const gid = seriesGradId.get(s.name) ?? `lat-${uid}`
            return (
              <g key={s.name}>
                {filled && paths.area && <path d={paths.area} fill={`url(#${gid})`} />}
                {paths.line && (
                  <path
                    d={paths.line}
                    fill="none"
                    stroke={s.color}
                    strokeOpacity={dimmed ? 0.1 : 1}
                    strokeWidth={width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {paths.isolated.map((pt, idx) => (
                  <circle
                    key={`iso-${s.name}-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 3.5 : 2.5}
                    fill={s.color}
                    fillOpacity={dimmed ? 0.15 : 0.95}
                  />
                ))}
                {paths.outliers.map((pt, idx) => (
                  <polygon
                    key={`out-${s.name}-${idx}`}
                    points={`${pt.x.toFixed(1)},${(PAD_T + 1).toFixed(1)} ${(pt.x - 3).toFixed(1)},${(PAD_T + 6.5).toFixed(1)} ${(pt.x + 3).toFixed(1)},${(PAD_T + 6.5).toFixed(1)}`}
                    fill={s.color}
                    fillOpacity={dimmed ? 0.12 : 0.9}
                  />
                ))}
              </g>
            )
          })}

          {/* 当前值高亮点(单来源) */}
          {singleSeries && lastT != null && chartHeadline != null && (
            <circle
              cx={xOf(lastT)}
              cy={yOf(chartHeadline)}
              r={3.5}
              fill={singleSeries.color}
              stroke="hsl(var(--background))"
              strokeWidth={2}
            />
          )}
        </g>
      </>
    ),
    [
      visibleSeries,
      activeHover,
      seriesGradId,
      uid,
      single,
      plotW,
      plotH,
      yTicks,
      yOf,
      xTicks,
      xOf,
      tSpan,
      singleSeries,
      chartAvgForRef,
      avgForRef,
      lossLineItems,
      active,
      sortedVisibleSeries,
      seriesPaths,
      lastT,
      chartHeadline,
    ],
  )

  useEffect(() => {
    try {
      localStorage.setItem(lossKey, showLossLines ? '1' : '0')
    } catch {
      // ignore storage failure
    }
  }, [lossKey, showLossLines])

  // HTTP 等可选探测:后端无该类型数据时整块隐藏
  if (hiddenBlock) return null

  return (
    <Section title={`${title} · 近 ${range.label}`}>
      {/* 概览:当前/代表延迟 + 质量分级 + 时间范围 */}
      <div className="flex items-center justify-between flex-wrap gap-2 -mt-1 mb-3">
        <div className="flex items-baseline gap-2">
          <span
            className="text-2xl font-bold tabular-nums leading-none"
            style={{ color: q.color }}
          >
            {headline != null ? headline.toFixed(1) : '—'}
          </span>
          <span className="text-xs text-muted-foreground">ms</span>
          <span className="text-[11px] text-muted-foreground ml-1">
            {single ? '最新' : '最优均值'}
          </span>
          {q.tier >= 0 && (
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-medium ml-1"
              style={{ background: `${q.color}1f`, color: q.color }}
            >
              {q.label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {zoomRange && (
            <button
              type="button"
              onClick={() => setZoomRange(null)}
              className="px-2 py-1 rounded-md text-[11px] sm:text-[10px] font-medium border border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="恢复完整时间范围（也可双击图表）"
            >
              重置缩放
            </button>
          )}
          <button
            type="button"
            aria-pressed={showLossLines}
            onClick={() => setShowLossLines(v => !v)}
            className={cn(
              'px-2.5 py-1 rounded-md text-[11px] sm:text-[10px] font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              showLossLines
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15'
                : 'border-border bg-muted text-muted-foreground hover:text-foreground',
            )}
            title={showLossLines ? '隐藏丢包竖线' : '显示丢包竖线'}
          >
            丢包线
          </button>
          <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="时间范围">
            {LATENCY_RANGES.map((r, i) => (
              <button
                key={r.short}
                type="button"
                aria-pressed={i === rangeIdx}
                onClick={() => setRangeIdx(i)}
                className={cn(
                  'px-2 py-1 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  i === rangeIdx
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {r.short}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={chartBoxRef} className="relative h-72 sm:h-80">
        {empty && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            {loading ? '加载中…' : `暂无 ${type} 数据`}
          </div>
        )}
        {!empty && (
          <svg
            width={boxSize.w}
            height={boxSize.h}
            viewBox={`0 0 ${boxSize.w} ${boxSize.h}`}
            className="block h-full w-full select-none overflow-visible cursor-crosshair"
            onMouseDown={handleSvgMouseDown}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={commitDragZoom}
            onDoubleClick={handleSvgDoubleClick}
            onMouseLeave={handleSvgMouseLeave}
            role="img"
            aria-label={`${title} 延迟趋势图（可拖拽框选放大，双击重置）`}
          >
            {staticSvgLayer}

            {/* 拖拽框选缩放区域 */}
            {dragSel && Math.abs(dragSel.curX - dragSel.startX) >= 4 && (
              <rect
                x={Math.min(dragSel.startX, dragSel.curX)}
                y={PAD_T}
                width={Math.abs(dragSel.curX - dragSel.startX)}
                height={plotH}
                fill="hsl(var(--primary))"
                fillOpacity={0.14}
                stroke="hsl(var(--primary))"
                strokeOpacity={0.6}
                strokeWidth={1}
              />
            )}

            {/* 悬停竖线与高亮点(动态层,仅随 hoverPos 更新) */}
            {hoverPos && (
              <g clipPath={`url(#clip-${uid})`}>
                <line
                  x1={hoverPos.x}
                  x2={hoverPos.x}
                  y1={PAD_T}
                  y2={PAD_T + plotH}
                  stroke="hsl(var(--primary))"
                  strokeOpacity={0.25}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
                {visibleSeries.map(s => {
                  const near = nearestSample(seriesSamples.get(s.name), hoverPos.t)
                  if (!near || Math.abs(near.t - hoverPos.t) > tolerance) return null
                  const isActive = s.name === active
                  const dimmed = !!active && !isActive
                  return (
                    <circle
                      key={`dot-${s.name}`}
                      cx={xOf(near.t)}
                      cy={yOf(near.v)}
                      r={isActive ? 4 : 3}
                      fill={s.color}
                      fillOpacity={dimmed ? 0.25 : 1}
                      stroke="hsl(var(--background))"
                      strokeWidth={1.5}
                    />
                  )
                })}
              </g>
            )}
          </svg>
        )}
        {!empty && hoverPos && (() => {
          const estH = Math.min(boxSize.h - 16, 42 + Math.min(visibleSeries.length, 9) * 20)
          const topPx = Math.max(8, Math.min(Math.max(8, boxSize.h - estH - 8), hoverPos.y - 24))
          return (
            <div
              className="pointer-events-none absolute z-20"
              style={{
                top: topPx,
                ...(hoverPos.x > boxSize.w * 0.55
                  ? { right: Math.max(8, boxSize.w - hoverPos.x + 12) }
                  : { left: Math.max(8, hoverPos.x + 12) }),
              }}
            >
              <LatencyTooltip
                active
                label={hoverPos.t}
                samples={seriesSamples}
                losses={seriesLosses}
                series={visibleSeries}
                tolerance={tolerance}
                hovered={active}
                isLight={isLight}
              />
            </div>
          )
        })()}
        {!empty && active && (
          <div className="pointer-events-none absolute right-2 top-1.5 z-10 flex items-center gap-1.5 rounded-md border border-border/50 bg-popover/90 px-2 py-1 text-[11px] font-medium shadow-sm backdrop-blur max-w-[48%]">
            <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: activeColor ?? undefined }} />
            <span className="truncate">{active}</span>
            {activeLast != null && (
              <span className="font-mono tabular-nums shrink-0" style={{ color: activeColor ?? undefined }}>
                {activeLast.toFixed(1)}ms
              </span>
            )}
          </div>
        )}
        {!empty && yd.outliers > 0 && (
          <button
            type="button"
            onClick={() => setFullScale(v => !v)}
            title={fullScale ? '切回自适应量程' : '展开完整量程查看峰值'}
            className="absolute left-12 top-1 z-10 max-w-[48%] truncate rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-mono text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors cursor-pointer"
          >
            {fullScale
              ? `完整量程 (峰值 ${yd.max?.toFixed(0)}ms) · 返回自适应`
              : `${yd.outliers} 次离群 > ${yd.cap}ms · 峰值 ${yd.max?.toFixed(0)}ms · 展开`}
          </button>
        )}
        {!empty && loading && (
          <div className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
        )}
      </div>

      {stats.length > 0 && (
        <div className="mt-3 border-t pt-3">
          {hidden.size > 0 && (
            <div className="flex items-center justify-between gap-2 px-2 pb-1.5 text-[11px] text-muted-foreground">
              <span>
                已显示 {visibleSeries.length} / {series.length} 个来源（双击来源可独显）
              </span>
              <button
                type="button"
                onClick={showAll}
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 transition-colors"
              >
                全部显示
              </button>
            </div>
          )}
          {/* 移动端表头 */}
          <div className="flex sm:hidden items-center justify-between gap-2 px-2 pb-1 text-[11px] text-muted-foreground">
            <span>来源</span>
            <span className="flex items-center gap-2 shrink-0">
              <span className="w-10 text-center">质量</span>
              <span className="min-w-[68px] text-right">平均</span>
            </span>
          </div>
          {/* 平板/桌面端表头 */}
          <div className={cn('hidden px-2 pb-1 text-[11px] text-muted-foreground', LATENCY_STATS_GRID)}>
            <span>来源</span>
            <span className="text-center">趋势</span>
            <span className="text-center">质量</span>
            <span className="text-right">平均</span>
            <span className="text-right">抖动</span>
            <span className="text-right">丢包</span>
          </div>
          <div className="space-y-1 sm:space-y-0.5">
            {stats.map(s => (
              <LatencyStatsRow
                key={s.name}
                stat={s}
                spark={sparkBySeries.get(s.name) ?? EMPTY_SPARK}
                hidden={hidden.has(s.name)}
                hovered={hoveredSeries === s.name}
                dimmed={!!activeHover && activeHover !== s.name}
                isLight={isLight}
                onToggle={toggle}
                onSolo={solo}
                onHover={handleRowHover}
              />
            ))}
          </div>
        </div>
      )}
    </Section>
  )
})

const EMPTY_SPARK: (number | null)[] = []

function LatencyTooltip({ active, label, samples, losses, series, tolerance, hovered, isLight }: {
  active?: boolean
  label?: number
  samples: Map<string, { t: number; v: number }[]>
  losses: Map<string, number[]>
  series: ChartSeries[]
  tolerance: number
  hovered: string | null
  isLight: boolean
}) {
  if (!active || label == null) return null
  // 对每个来源二分定位"离 hover 时刻最近的一次事件"(有效采样或丢包)
  const rows: { name: string; color: string; value: number | null; near: boolean; loss: boolean }[] = []
  for (const s of series) {
    const near = nearestSample(samples.get(s.name), label)
    const nearLoss = nearestTs(losses.get(s.name), label)
    const sampleDist = near ? Math.abs(near.t - label) : Infinity
    const lossDist = nearLoss != null ? Math.abs(nearLoss - label) : Infinity

    if (lossDist <= tolerance && lossDist <= sampleDist) {
      rows.push({ name: s.name, color: s.color, value: null, near: lossDist > 2000, loss: true })
    } else if (near && sampleDist <= tolerance) {
      rows.push({ name: s.name, color: s.color, value: near.v, near: sampleDist > 2000, loss: false })
    }
  }
  if (!rows.length) return null
  // 当前高亮来源置顶,其余按延迟升序(丢包排最后)
  rows.sort((a, b) => {
    if (a.name === hovered && b.name !== hovered) return -1
    if (b.name === hovered && a.name !== hovered) return 1
    const av = a.value ?? Infinity
    const bv = b.value ?? Infinity
    return av - bv
  })

  return (
    <div className="rounded-lg border border-border/60 bg-popover/95 backdrop-blur px-3 py-2 shadow-xl text-xs max-h-[55vh] overflow-auto">
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <span className="text-[10px] text-muted-foreground font-mono">
          {new Date(label).toLocaleTimeString()}
        </span>
        <span className="text-[10px] text-muted-foreground">{rows.length} 来源</span>
      </div>
      <div className="space-y-1">
        {rows.map(p => {
          const q = latencyQuality(p.value, isLight)
          return (
            <div
              key={p.name}
              className={cn(
                'flex items-center gap-2 rounded px-1 -mx-1',
                hovered === p.name && 'bg-muted/70 font-semibold',
              )}
            >
              <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: p.color }} />
              <span className="truncate max-w-[140px]">{p.name}</span>
              {p.loss ? (
                <span className="ml-auto font-mono tabular-nums text-rose-600 dark:text-rose-400 font-medium">
                  丢包{p.near ? '~' : ''}
                </span>
              ) : (
                <span className="ml-auto font-mono tabular-nums" style={{ color: q.color }}>
                  {p.value!.toFixed(1)}ms{p.near ? '~' : ''}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const MiniSpark = memo(function MiniSpark({ values, color }: { values: (number | null)[]; color: string }) {
  const pts = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (pts.length < 2) return <div className="h-5 w-full" />
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  const range = max - min || 1
  const w = 220
  const h = 18
  const n = values.length
  const coords: string[] = []
  values.forEach((v, i) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return
    const x = n > 1 ? (i / (n - 1)) * w : 0
    const y = h - ((v - min) / range) * (h - 2) - 1
    coords.push(`${x.toFixed(1)},${y.toFixed(1)}`)
  })
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" height={h} className="overflow-visible w-full">
      <polyline points={coords.join(' ')} fill="none" stroke={color} strokeWidth={1.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
    </svg>
  )
})

const LatencyStatsRow = memo(function LatencyStatsRow({
  stat,
  spark,
  hidden,
  hovered,
  dimmed,
  isLight,
  onToggle,
  onSolo,
  onHover,
}: {
  stat: LatencyStats
  spark: (number | null)[]
  hidden: boolean
  hovered: boolean
  dimmed: boolean
  isLight: boolean
  onToggle: (name: string) => void
  onSolo: (name: string) => void
  onHover: (name: string, hover: boolean) => void
}) {
  const { name, color, avg, min, p95, max, jitter, lossRate } = stat
  const q = latencyQuality(avg, isLight)
  const quantileTitle =
    min != null && p95 != null && max != null
      ? `最小 ${min.toFixed(1)}ms · P95 ${p95.toFixed(1)}ms · 最大 ${max.toFixed(1)}ms`
      : undefined

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={!hidden}
      title="点击隐藏/显示，双击独显"
      onClick={() => onToggle(name)}
      onDoubleClick={e => {
        e.preventDefault()
        onSolo(name)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onToggle(name)
        }
      }}
      onMouseEnter={() => onHover(name, true)}
      onMouseLeave={() => onHover(name, false)}
      className={cn(
        'px-2 py-2 sm:py-1.5 rounded-md text-xs cursor-pointer select-none transition-all hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        LATENCY_STATS_GRID,
        hidden && 'opacity-35',
        dimmed && 'opacity-35',
        hovered && 'bg-muted/70 ring-1 ring-border',
      )}
    >
      {/* 移动端 (< sm): 紧凑双行布局，避免多列挤压和横向溢出 */}
      <div className="sm:hidden flex flex-col gap-0.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
            <span className="truncate" title={name}>{name}</span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="w-10 text-center">
              {q.tier >= 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap" style={{ background: `${q.color}1f`, color: q.color }}>
                  {q.label}
                </span>
              )}
            </span>
            <span className="min-w-[68px] text-right tabular-nums font-mono whitespace-nowrap" style={{ color: q.tier >= 0 ? q.color : undefined }}>
              {avg != null ? ms(avg) : '—'}
            </span>
          </span>
        </div>
        <div className="flex items-center gap-3 pl-[18px] text-[11px] text-muted-foreground">
          {p95 != null && (
            <span className="tabular-nums font-mono">
              P95 {p95.toFixed(0)}ms
            </span>
          )}
          <span className="tabular-nums font-mono">
            抖动 {jitter != null ? `${jitter.toFixed(0)}ms` : '—'}
          </span>
          <span
            className={cn(
              'tabular-nums font-mono',
              lossRate >= 5 && 'text-rose-600 dark:text-rose-400 font-medium',
            )}
          >
            丢包 {lossRate.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* 平板/桌面端 (>= sm): 6 列响应式网格 */}
      <span className="hidden sm:flex items-center gap-2 min-w-0">
        <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
        <span className="truncate" title={name}>{name}</span>
      </span>
      <span className="hidden sm:flex justify-center overflow-hidden">
        <MiniSpark values={spark} color={color} />
      </span>
      <span className="hidden sm:block text-center">
        {q.tier >= 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap" style={{ background: `${q.color}1f`, color: q.color }}>
            {q.label}
          </span>
        )}
      </span>
      <span
        className="hidden sm:block text-right tabular-nums font-mono whitespace-nowrap"
        style={{ color: q.tier >= 0 ? q.color : undefined }}
        title={quantileTitle}
      >
        {avg != null ? ms(avg) : '—'}
      </span>
      <span className="hidden sm:block text-right tabular-nums font-mono text-muted-foreground whitespace-nowrap">
        {jitter != null ? `${jitter.toFixed(0)}ms` : '—'}
      </span>
      <span
        className={cn(
          'hidden sm:block text-right tabular-nums font-mono whitespace-nowrap',
          lossRate >= 5 ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-muted-foreground',
        )}
      >
        {lossRate.toFixed(0)}%
      </span>
    </div>
  )
})

function CostSection({ meta }: { meta: NodeMeta }) {
  const days = remainingDays(meta.expireTime)
  const value = remainingValue(meta)
  const progress = cycleProgress(meta)
  const code = normalizeCurrency(meta.priceUnit)

  let daysLabel: string
  let daysClass = ''
  if (days == null) daysLabel = '未设置'
  else if (days < 0) {
    daysLabel = `已过期 ${Math.abs(days)} 天`
    daysClass = 'text-rose-600 dark:text-rose-400 font-medium'
  } else if (days === 0) {
    daysLabel = '今日到期'
    daysClass = 'text-rose-600 dark:text-rose-400 font-medium'
  } else if (days <= 7) {
    daysLabel = `${days} 天`
    daysClass = 'text-rose-600 dark:text-rose-400'
  } else if (days <= 30) {
    daysLabel = `${days} 天`
    daysClass = 'text-amber-600 dark:text-amber-400'
  } else {
    daysLabel = `${days} 天`
  }

  const barColor =
    days == null || days < 0
      ? 'bg-muted-foreground/40'
      : days <= 7
        ? 'bg-rose-500'
        : days <= 30
          ? 'bg-amber-500'
          : 'bg-emerald-500'

  return (
    <Section title="费用">
      <KV
        k="费用"
        v={
          meta.price > 0
            ? meta.priceCycle > 0
              ? `${formatMoney(meta.price, code)} / ${meta.priceCycle} 天`
              : `${formatMoney(meta.price, code)} · 一次性`
            : null
        }
      />
      <KV k="到期" v={meta.expireTime || null} />
      <KV k="剩余" v={<span className={daysClass}>{daysLabel}</span>} />
      <KV k="剩余价值" v={meta.price > 0 && meta.priceCycle > 0 ? formatMoney(value, code) : null} />

      {meta.expireTime && days != null && meta.priceCycle > 0 && (
        <div className="mt-3 h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all', barColor)}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </Section>
  )
}
