import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { EffectScatterChart, ScatterChart } from 'echarts/charts'
import { GeoComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { AlertTriangle, ChevronRight, RefreshCw, X } from 'lucide-react'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { Flag } from './Flag'
import { StatusDot } from './StatusDot'
import { displayName, distroLogo } from '../utils/derive'
import { useAppearance } from '../hooks/useAppearance'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { useEscapeHandler } from '../utils/modalStack'
import type { Node } from '../types'

echarts.use([GeoComponent, TooltipComponent, EffectScatterChart, ScatterChart, CanvasRenderer])

const MAP_W = 900
const MAP_H = 520
const GEO_URL = `${import.meta.env.BASE_URL}world.geo.json`

interface Accent { h: number; s: number; isLight: boolean }

/** 读取当前强调色 HSL(--primary)与背景明暗(--background 亮度) */
function readAccent(isLightFallback: boolean): Accent {
  if (typeof document === 'undefined') return { h: 189, s: 90, isLight: isLightFallback }
  const cs = getComputedStyle(document.documentElement)
  const parts = cs.getPropertyValue('--primary').trim().split(/\s+/)
  const h = parseFloat(parts[0])
  const s = parseFloat(parts[1])
  const bgL = parseFloat(cs.getPropertyValue('--background').trim().split(/\s+/)[2])
  return {
    h: Number.isFinite(h) ? h : 189,
    s: Number.isFinite(s) ? s : 90,
    isLight: Number.isFinite(bgL) ? bgL > 50 : isLightFallback,
  }
}

const cnameMap = new Map<string, string>()
const knownA2 = new Set<string>()
const countryCenter = new Map<string, [number, number]>()
let mapPromise: Promise<void> | null = null

interface CountryEntry {
  online: number
  offline: number
  nodes: Node[]
}

interface Props {
  nodes: Node[]
  onOpen?: (uuid: string) => void
}

function ringBbox(ring: number[][]) {
  let minLng = Infinity
  let maxLng = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }
  return { minLng, maxLng, minLat, maxLat, w: maxLng - minLng, h: maxLat - minLat }
}

function tinyMeta(geometry: any): { center: [number, number]; size: number } | null {
  if (!geometry?.coordinates) return null
  const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]
  let best: ReturnType<typeof ringBbox> | null = null
  let bestArea = -1
  for (const poly of polygons) {
    const outer = poly[0]
    if (!outer) continue
    const bb = ringBbox(outer)
    const area = bb.w * bb.h
    if (area > bestArea) {
      bestArea = area
      best = bb
    }
  }
  if (!best) return null
  return {
    center: [(best.minLng + best.maxLng) / 2, (best.minLat + best.maxLat) / 2],
    size: Math.max(best.w, best.h),
  }
}

function ensureMap() {
  if (!mapPromise) {
    mapPromise = fetch(GEO_URL)
      .then(r => {
        if (!r.ok) throw new Error(`地图数据加载失败 (${r.status})`)
        return r.json()
      })
      .then(geo => {
        for (const f of geo.features ?? []) {
          const a2 = f.properties?.name
          if (!a2) continue
          knownA2.add(a2)
          if (f.properties?.cname) cnameMap.set(a2, f.properties.cname)
          const m = tinyMeta(f.geometry)
          if (m) countryCenter.set(a2, m.center)
        }
        echarts.registerMap('world', geo)
      })
      .catch(err => {
        mapPromise = null
        throw err
      })
  }
  return mapPromise
}

function WorldMapInner({ nodes, onOpen }: Props) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [retrySeq, setRetrySeq] = useState(0)
  const [pickedA2, setPickedA2] = useState<string | null>(null)
  const [renderA2, setRenderA2] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const { accent: accentCode, preset, resolvedMode } = useAppearance()
  const reduced = usePrefersReducedMotion()
  const [accent, setAccent] = useState<Accent>(() => readAccent(resolvedMode === 'light'))

  useLayoutEffect(() => {
    setAccent(readAccent(resolvedMode === 'light'))
  }, [accentCode, preset, resolvedMode])

  useEffect(() => {
    let cancelled = false
    setError(null)
    ensureMap()
      .then(() => {
        if (!cancelled) setReady(true)
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)))
      })
    return () => {
      cancelled = true
    }
  }, [retrySeq])

  useEffect(() => {
    if (pickedA2) {
      setRenderA2(pickedA2)
    } else if (renderA2) {
      const t = window.setTimeout(() => setRenderA2(null), 160)
      return () => clearTimeout(t)
    }
  }, [pickedA2, renderA2])

  // Escape 关闭国家节点浮层(参与全局 LIFO 栈,避免遮盖上方弹层)
  useEscapeHandler(() => setPickedA2(null), Boolean(pickedA2))

  const { byCountry, total } = useMemo(() => {
    const map = new Map<string, CountryEntry>()
    let total = 0
    for (const n of nodes) {
      const a2 = n.meta?.region?.trim().toUpperCase()
      if (!a2 || !/^[A-Z]{2}$/.test(a2)) continue
      total++
      const e = map.get(a2) || { online: 0, offline: 0, nodes: [] }
      if (n.online) e.online++
      else e.offline++
      e.nodes.push(n)
      map.set(a2, e)
    }
    return { byCountry: map, total }
  }, [nodes])

  const summary = useMemo(() => {
    let online = 0, offline = 0
    for (const e of byCountry.values()) { online += e.online; offline += e.offline }
    return { online, offline, countries: byCountry.size }
  }, [byCountry])

  const dataSig = useMemo(
    () =>
      [...byCountry.entries()]
        .map(([k, v]) => `${k}:${v.online}/${v.offline}`)
        .sort()
        .join(','),
    [byCountry],
  )

  const liveRef = useRef({ byCountry, onOpen })
  useEffect(() => {
    liveRef.current = { byCountry, onOpen }
  })

  useEffect(() => {
    if (pickedA2 && !byCountry.has(pickedA2)) {
      setPickedA2(null)
    }
  }, [pickedA2, byCountry])

  const option = useMemo(
    () => buildOption(byCountry, accent, reduced),
    [dataSig, ready, accent.h, accent.s, accent.isLight, reduced],
  )

  useEffect(() => {
    if (!ready || !wrapRef.current) return
    if (!chartRef.current) {
      const chart = echarts.init(wrapRef.current)
      chartRef.current = chart
      chart.on('click', (p: any) => {
        const cur = liveRef.current
        const a2 = p?.data?.a2 || p?.name
        const e = a2 ? cur.byCountry.get(a2) : null
        if (!e) {
          setPickedA2(null)
          return
        }
        if (e.nodes.length === 1) cur.onOpen?.(e.nodes[0].uuid)
        else setPickedA2(a2)
      })
      chart.getZr().on('click', (ev: any) => {
        if (!ev.target) setPickedA2(null)
      })
    }
    chartRef.current.setOption(option, true)
  }, [ready, option])

  useEffect(() => {
    if (!ready || !chartRef.current || !wrapRef.current) return
    let rafId = 0
    const ro = new ResizeObserver(() => {
      if (rafId) return
      rafId = requestAnimationFrame(() => {
        rafId = 0
        chartRef.current?.resize()
      })
    })
    ro.observe(wrapRef.current)
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [ready])

  useEffect(() => {
    return () => {
      chartRef.current?.dispose()
      chartRef.current = null
    }
  }, [])

  const renderEntry = renderA2 ? byCountry.get(renderA2) ?? null : null

  return (
    <Card className="p-3 sm:p-4 card-glass">
      <div className="flex items-center gap-3 mb-3 px-1 flex-wrap">
        <div className="text-sm font-semibold">地理分布</div>
        <div className="flex items-center gap-3 text-xs font-mono ml-auto">
          <span className="text-muted-foreground">{summary.countries} 地区</span>
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{summary.online} 在线
          </span>
          {summary.offline > 0 && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50" />{summary.offline} 离线
            </span>
          )}
        </div>
      </div>

      <div
        className="relative w-full min-h-[260px] sm:min-h-[340px] overflow-hidden rounded-xl border border-border/60"
        style={{
          aspectRatio: `${MAP_W} / ${MAP_H}`,
          background: accent.isLight
            ? `radial-gradient(120% 90% at 50% -10%, hsl(${accent.h} ${Math.min(accent.s, 45)}% 82%), hsl(var(--background)))`
            : `radial-gradient(120% 90% at 50% -10%, hsl(${accent.h} ${Math.min(accent.s, 60)}% 12%), hsl(${accent.h} 18% 5%))`,
        }}
      >
        <div ref={wrapRef} className="absolute inset-0" />

        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center text-sm text-foreground bg-background/70 backdrop-blur-sm">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <div>地图加载失败</div>
            <div className="text-xs text-muted-foreground break-all max-w-sm">{error.message}</div>
            <Button
              variant="outline"
              size="sm"
              className="mt-1 gap-1.5"
              onClick={() => setRetrySeq(n => n + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重试加载
            </Button>
          </div>
        )}

        {!error && ready && total === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground pointer-events-none">
            没有节点设置过国家代码
          </div>
        )}

        {renderEntry && renderA2 && (
          <NodePopover
            a2={renderA2}
            entry={renderEntry}
            open={pickedA2 === renderA2}
            onPick={uuid => {
              setPickedA2(null)
              onOpen?.(uuid)
            }}
            onClose={() => setPickedA2(null)}
          />
        )}

        <div className="absolute bottom-3 right-4 z-10 font-mono text-sm font-semibold tracking-wider text-foreground/70 pointer-events-none uppercase">
          {total} nodes
        </div>
      </div>
    </Card>
  )
}

export const WorldMap = memo(WorldMapInner)

function buildOption(byCountry: Map<string, CountryEntry>, accent: Accent, reduced: boolean) {
  const entries = [...byCountry.entries()].filter(([a2]) => knownA2.has(a2))
  const { h, s, isLight } = accent

  // 亮主题(像素等)用浅陆地 + 黑描边;暗主题保持深色科技风
  const land = isLight ? `hsl(${h} 32% 80%)` : 'rgba(148,163,184,0.08)'
  const landBorder = isLight ? 'hsl(0 0% 16% / 0.6)' : `hsl(${h} ${s}% 55% / 0.16)`
  const landBorderW = isLight ? 1 : 0.5
  const activeLand = isLight ? `hsl(${h} ${Math.min(s, 70)}% 58%)` : `hsl(${h} ${Math.min(s, 70)}% 26%)`
  const emphasisLand = isLight ? `hsl(${h} ${s}% 48%)` : `hsl(${h} ${s}% 40%)`
  const accentColor = isLight ? `hsl(${h} ${s}% 38%)` : `hsl(${h} ${s}% 56%)`
  const accentGlow = isLight ? `hsl(${h} ${s}% 42% / 0.5)` : `hsl(${h} ${s}% 60% / 0.55)`

  const regions = entries.map(([a2]) => ({
    name: a2,
    itemStyle: { areaColor: activeLand },
  }))

  const points = entries
    .map(([a2, e]) => {
      const c = countryCenter.get(a2)
      if (!c) return null
      const v = e.online + e.offline
      const allOnline = e.offline === 0
      return {
        name: cnameMap.get(a2) || a2,
        a2,
        online: e.online,
        offline: e.offline,
        value: [c[0], c[1], v],
        symbolSize: 7 + Math.min(22, Math.sqrt(v) * 5),
        itemStyle: {
          color: allOnline ? accentColor : '#f59e0b',
          shadowBlur: reduced ? 0 : 12,
          shadowColor: allOnline ? accentGlow : 'rgba(245,158,11,0.5)',
        },
      }
    })
    .filter((x): x is NonNullable<typeof x> => x != null)

  const tipBg = isLight ? 'rgba(255,255,255,0.97)' : 'rgba(15,18,30,0.95)'
  const tipText = isLight ? '#1f2937' : '#e5e7eb'

  return {
    animation: !reduced,
    backgroundColor: 'transparent',
    geo: {
      map: 'world',
      roam: false,
      zoom: 1.2,
      layoutCenter: ['50%', '54%'] as [string, string],
      layoutSize: '128%',
      selectedMode: false,
      silent: false,
      itemStyle: {
        areaColor: land,
        borderColor: landBorder,
        borderWidth: landBorderW,
      },
      emphasis: {
        label: { show: false },
        itemStyle: { areaColor: emphasisLand },
      },
      regions,
    },
    tooltip: {
      trigger: 'item' as const,
      backgroundColor: tipBg,
      borderColor: `hsl(${h} ${s}% 55% / 0.4)`,
      borderWidth: 1,
      padding: [8, 12] as [number, number],
      textStyle: { color: tipText, fontSize: 12 },
      formatter: (p: any) => {
        const d = p?.data
        if (!d?.a2) return ''
        const cname = cnameMap.get(d.a2)
        const head = cname ? `${cname} <span style="color:#94a3b8">${d.a2}</span>` : d.a2
        const offline = d.offline
          ? ` <span style="color:#94a3b8">· ${d.offline} 离线</span>`
          : ''
        return `<b>${head}</b><br/>${d.online + d.offline} 节点 <span style="color:#34d399">· ${d.online} 在线</span>${offline}`
      },
    },
    series: [
      reduced
        ? {
            type: 'scatter' as const,
            coordinateSystem: 'geo' as const,
            geoIndex: 0,
            zlevel: 2,
            symbol: 'circle' as const,
            emphasis: { scale: 1.3 },
            data: points,
          }
        : {
            type: 'effectScatter' as const,
            coordinateSystem: 'geo' as const,
            geoIndex: 0,
            zlevel: 2,
            symbol: 'circle' as const,
            showEffectOn: 'render' as const,
            rippleEffect: { brushType: 'stroke' as const, scale: 3.2, period: 4 },
            emphasis: { scale: 1.4 },
            data: points,
          },
    ],
  }
}

function NodePopover({
  a2,
  entry,
  open,
  onPick,
  onClose,
}: {
  a2: string
  entry: CountryEntry
  open: boolean
  onPick: (uuid: string) => void
  onClose: () => void
}) {
  const cname = cnameMap.get(a2) || a2
  return (
    <div
      role="dialog"
      aria-label={`${cname} 节点列表`}
      data-state={open ? 'open' : 'closed'}
      className="absolute inset-x-2 bottom-2 sm:inset-auto sm:right-3 sm:top-3 z-20 sm:w-64 max-h-[calc(100%-1rem)] sm:max-h-[calc(100%-1.5rem)] flex flex-col rounded-lg border border-border bg-popover text-popover-foreground shadow-xl overflow-hidden origin-bottom sm:origin-top-right duration-150 fill-mode-forwards data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
      onClick={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
    >
      <div key={a2} className="flex flex-col min-h-0 flex-1 animate-in fade-in-0 duration-100 fill-mode-forwards">
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border/70 shrink-0">
          <Flag code={a2} className="shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate leading-tight">{cname}</div>
            <div className="text-[11px] text-muted-foreground font-mono mt-0.5">
              <span className="text-emerald-600 dark:text-emerald-400">{entry.online} 在线</span>
              {entry.offline > 0 && <span className="ml-2">{entry.offline} 离线</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="-mr-1 h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-accent-foreground hover:bg-accent shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto py-1">
          {entry.nodes.map(n => {
            const logo = distroLogo(n)
            return (
              <button
                key={n.uuid}
                type="button"
                onClick={() => onPick(n.uuid)}
                className="group w-full flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs hover:bg-accent hover:text-accent-foreground text-left transition-colors focus-visible:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground"
              >
                <StatusDot online={n.online} className="w-1.5 h-1.5 ring-1" />
                {logo && (
                  <img
                    src={logo}
                    alt=""
                    className="w-3.5 h-3.5 shrink-0 object-contain opacity-80"
                    loading="lazy"
                  />
                )}
                <span className="truncate flex-1">{displayName(n)}</span>
                <ChevronRight className="h-3 w-3 text-muted-foreground/40 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-current" />
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
