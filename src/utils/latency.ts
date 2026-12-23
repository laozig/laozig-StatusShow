import type { LatencyType, TaskQueryResult } from '../types'

// 深色背景友好的定性调色板
const PALETTE_DARK = [
  '#60a5fa', '#f472b6', '#34d399', '#fbbf24',
  '#a78bfa', '#22d3ee', '#fb923c', '#4ade80',
  '#e879f9', '#38bdf8', '#facc15', '#2dd4bf',
  '#fca5a5', '#c4b5fd', '#a3e635', '#f9a8d4',
]

// 浅色背景友好的高对比调色板（避免亮色粉彩在白底上发灰不可读）
const PALETTE_LIGHT = [
  '#2563eb', '#db2777', '#059669', '#d97706',
  '#7c3aed', '#0891b2', '#ea580c', '#16a34a',
  '#c026d3', '#0284c7', '#ca8a04', '#0d9488',
  '#dc2626', '#6d28d9', '#65a30d', '#be185d',
]

export function seriesColor(index: number, isLight = false) {
  const palette = isLight ? PALETTE_LIGHT : PALETTE_DARK
  if (index < palette.length) return palette[index]
  const hue = (index * 137.508) % 360
  return `hsl(${hue.toFixed(1)}deg 68% ${isLight ? '40%' : '62%'})`
}

export function normalizeLatencyTs(ts: number) {
  return ts < 1_000_000_000_000 ? ts * 1000 : ts
}

function safeSeriesName(raw: string | undefined): string {
  const name = raw?.trim() || '未知'
  // 防止来源名恰好叫 't' 覆盖图表 X 轴时间戳字段
  return name === 't' ? 't ' : name
}

function pickValue(row: TaskQueryResult, type: LatencyType): number | null {
  const v = row.task_event_result?.[type]
  return row.success && typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

function seriesNames(rows: TaskQueryResult[]) {
  const set = new Set<string>()
  for (const r of rows) set.add(safeSeriesName(r.cron_source))
  return [...set].sort((a, b) => a.localeCompare(b))
}

export interface ChartPoint {
  t: number
  [series: string]: number | null
}

export interface DisplayChartPoint {
  t: number
  [series: string]: number | null
}

export interface ChartSeries {
  name: string
  color: string
}

/** 构建延迟图表数据 + 丢包标记集合 */
export function buildLatencyChart(rows: TaskQueryResult[], type: LatencyType, isLight = false) {
  const names = seriesNames(rows)
  const series: ChartSeries[] = names.map((name, i) => ({ name, color: seriesColor(i, isLight) }))
  const byTs = new Map<number, ChartPoint>()
  const lossPoints = new Set<string>() // "t-sourceName" 格式

  for (const r of rows) {
    if (!Number.isFinite(r.timestamp)) continue
    const t = normalizeLatencyTs(r.timestamp)
    const name = safeSeriesName(r.cron_source)
    let pt = byTs.get(t)
    if (!pt) {
      pt = { t }
      byTs.set(t, pt)
    }
    const val = pickValue(r, type)
    pt[name] = val
    if (val === null) lossPoints.add(`${t}-${name}`)
    else lossPoints.delete(`${t}-${name}`)
  }

  const data = [...byTs.values()].sort((a, b) => a.t - b.t)

  return { data, series, lossPoints }
}

export interface LatencyStats {
  name: string
  color: string
  avg: number | null
  min: number | null
  p95: number | null
  max: number | null
  jitter: number | null
  lossRate: number
}

export function computeLatencyStats(rows: TaskQueryResult[], type: LatencyType, isLight = false): LatencyStats[] {
  // 先按 (来源, 归一化时间戳) 去重并按时间升序，确保 jitter 与丢包率和图表口径完全一致
  const bySource = new Map<string, Map<number, number | null>>()
  for (const r of rows) {
    if (!Number.isFinite(r.timestamp)) continue
    const name = safeSeriesName(r.cron_source)
    const t = normalizeLatencyTs(r.timestamp)
    let tsMap = bySource.get(name)
    if (!tsMap) {
      tsMap = new Map()
      bySource.set(name, tsMap)
    }
    tsMap.set(t, pickValue(r, type))
  }

  const names = [...bySource.keys()].sort((a, b) => a.localeCompare(b))
  const stats = names.map<LatencyStats>((name, i) => {
    const entries = [...(bySource.get(name)?.entries() ?? [])].sort((a, b) => a[0] - b[0])
    const vals: number[] = []
    for (const [, v] of entries) {
      if (v != null) vals.push(v)
    }

    const color = seriesColor(i, isLight)
    const lossRate = entries.length ? ((entries.length - vals.length) / entries.length) * 100 : 0
    if (!vals.length) {
      return { name, color, avg: null, min: null, p95: null, max: null, jitter: null, lossRate }
    }

    const avg = vals.reduce((s, v) => s + v, 0) / vals.length
    const jitter =
      vals.length >= 2
        ? vals.slice(1).reduce((s, v, idx) => s + Math.abs(v - vals[idx]), 0) / (vals.length - 1)
        : null
    const sorted = [...vals].sort((a, b) => a - b)
    const min = sorted[0]
    const max = sorted[sorted.length - 1]
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]

    return { name, color, avg, min, p95, max, jitter, lossRate }
  })

  return stats.sort((a, b) => {
    const av = a.avg ?? Infinity
    const bv = b.avg ?? Infinity
    if (av !== bv) return av - bv
    const aj = a.jitter ?? Infinity
    const bj = b.jitter ?? Infinity
    if (aj !== bj) return aj - bj
    return a.lossRate - b.lossRate
  })
}

const TYPE_Y_CAP: Record<LatencyType, number> = {
  ping: 2000,
  tcp_ping: 2000,
  http_ping: 5000,
}

export interface LatencyDomain {
  domain: [number, number]
  cap: number
  outliers: number
  max: number | null
}

function niceCeil(v: number, step: number) {
  return Math.ceil(v / step) * step
}

export function latencyYDomain(data: ChartPoint[] | DisplayChartPoint[], names: string[], type: LatencyType): LatencyDomain {
  const hard = TYPE_Y_CAP[type] ?? 2000
  const step = type === 'http_ping' ? 100 : 25
  const floor = type === 'http_ping' ? 100 : 20
  const perSeriesP95: number[] = []
  let max = 0
  for (const n of names) {
    const vals: number[] = []
    for (const pt of data) {
      const v = pt[n]
      if (typeof v === 'number' && Number.isFinite(v)) {
        vals.push(v)
        if (v > max) max = v
      }
    }
    if (!vals.length) continue
    vals.sort((a, b) => a - b)
    perSeriesP95.push(vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))])
  }
  if (!perSeriesP95.length) return { domain: [0, floor], cap: floor, outliers: 0, max: null }

  const hiP95 = Math.max(...perSeriesP95)
  const adaptive = Math.max(floor, Math.min(hard, niceCeil(hiP95 * 1.15, step)))
  let outliers = 0
  for (const pt of data) {
    for (const n of names) {
      const v = pt[n]
      if (typeof v === 'number' && v > adaptive) outliers++
    }
  }
  return { domain: [0, adaptive], cap: adaptive, outliers, max }
}

export interface LatencyQuality {
  label: string
  tier: number
  color: string
  className: string
}

/** 按延迟毫秒分级,区分浅/深底色保证对比度 */
export function latencyQuality(ms: number | null | undefined, isLight = false): LatencyQuality {
  if (ms == null || !Number.isFinite(ms)) {
    return { label: '无数据', tier: -1, color: isLight ? '#64748b' : '#94a3b8', className: 'text-muted-foreground' }
  }
  if (ms <= 50) return { label: '极佳', tier: 0, color: isLight ? '#059669' : '#10b981', className: 'text-emerald-600 dark:text-emerald-400' }
  if (ms <= 100) return { label: '良好', tier: 1, color: isLight ? '#16a34a' : '#22c55e', className: 'text-green-600 dark:text-green-400' }
  if (ms <= 150) return { label: '一般', tier: 2, color: isLight ? '#b45309' : '#f59e0b', className: 'text-amber-600 dark:text-amber-400' }
  if (ms <= 250) return { label: '较差', tier: 3, color: isLight ? '#c2410c' : '#f97316', className: 'text-orange-600 dark:text-orange-400' }
  return { label: '很差', tier: 4, color: isLight ? '#e11d48' : '#f43f5e', className: 'text-rose-600 dark:text-rose-400' }
}

/**
 * Fritsch-Carlson Monotone-X 三次贝塞尔路径生成：
 * 保证曲线单调不超调、无水平切线台阶伪影，与 Recharts monotoneX 数学等价。
 */
export function buildMonotonePath(pts: { x: number; y: number }[]): string {
  const n = pts.length
  if (n === 0) return ''
  if (n === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`
  if (n === 2) {
    return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`
  }

  const dx = new Array<number>(n - 1)
  const slope = new Array<number>(n - 1)
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x
    slope[i] = dx[i] > 1e-6 ? (pts[i + 1].y - pts[i].y) / dx[i] : 0
  }

  const m = new Array<number>(n)
  m[0] = slope[0]
  m[n - 1] = slope[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      m[i] = 0
    } else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      m[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i])
    }
  }

  // Fritsch-Carlson 单调性约束
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slope[i]) < 1e-9) {
      m[i] = 0
      m[i + 1] = 0
    } else {
      const a = m[i] / slope[i]
      const b = m[i + 1] / slope[i]
      const s = a * a + b * b
      if (s > 9) {
        const tau = 3 / Math.sqrt(s)
        m[i] = tau * a * slope[i]
        m[i + 1] = tau * b * slope[i]
      }
    }
  }

  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i]
    const p1 = pts[i + 1]
    const h = dx[i] / 3
    const cp1x = p0.x + h
    const cp1y = p0.y + m[i] * h
    const cp2x = p1.x - h
    const cp2y = p1.y - m[i + 1] * h
    d += `C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`
  }
  return d
}

/** 按 1-2-2.5-5 序列生成友好的 Y 轴刻度与上界，避免出现 19/38/56ms 类非整数刻度 */
export function niceYTicks(maxVal: number, targetSteps = 4): { top: number; ticks: number[] } {
  const safeMax = Number.isFinite(maxVal) && maxVal > 0 ? maxVal : 20
  const rawStep = safeMax / Math.max(1, targetSteps)
  const mag = 10 ** Math.floor(Math.log10(rawStep))
  const norm = rawStep / mag
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10
  const step = niceNorm * mag
  const count = Math.max(2, Math.ceil(safeMax / step))
  const ticks: number[] = []
  for (let i = 0; i <= count; i++) {
    ticks.push(Math.round(step * i * 100) / 100)
  }
  return { top: ticks[ticks.length - 1], ticks }
}

/** 格式化 X 轴时间刻度：长跨度(>=12h)在首刻度或跨日时附带 MM-DD */
export function formatLatencyAxisTime(ts: number, spanMs: number, prevTs?: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const timeStr = `${hh}:${mm}`
  if (spanMs >= 12 * 60 * 60 * 1000) {
    const isDayChange =
      prevTs == null ||
      new Date(prevTs).getDate() !== d.getDate() ||
      new Date(prevTs).getMonth() !== d.getMonth()
    if (isDayChange) {
      const mo = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${mo}-${day} ${timeStr}`
    }
  }
  return timeStr
}
