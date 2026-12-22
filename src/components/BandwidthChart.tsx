import { useMemo, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, TrendingUp } from 'lucide-react'
import { bytes } from '../utils/format'
import { deriveUsage } from '../utils/derive'
import type { Node } from '../types'

interface Props {
  nodes: Map<string, Node>
}

interface Sample {
  t: number
  in: number
  out: number
}

export function BandwidthChart({ nodes }: Props) {
  const [history, setHistory] = useState<Sample[]>([])
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const maxPoints = 30

  const current = useMemo(() => {
    let netIn = 0, netOut = 0, latestTs = 0
    for (const n of nodes.values()) {
      if (n.meta?.hidden || !n.online) continue
      const u = deriveUsage(n)
      netIn += u.netIn || 0
      netOut += u.netOut || 0
      if (u.ts && u.ts > latestTs) latestTs = u.ts
    }
    return { netIn, netOut, latestTs }
  }, [nodes])

  // 结合在线节点最新上报时间戳:即使带宽平稳(如恒定 0 B/s),新轮询到来仍追加时间点
  const sampleKey = `${current.latestTs}|${current.netIn}|${current.netOut}`
  useEffect(() => {
    if (current.latestTs === 0 && current.netIn === 0 && current.netOut === 0) return
    const t = current.latestTs || Date.now()
    setHistory(prev => {
      const last = prev[prev.length - 1]
      if (last && last.t === t && last.in === current.netIn && last.out === current.netOut) {
        return prev
      }
      const next = [...prev, { t, in: current.netIn, out: current.netOut }]
      return next.slice(-maxPoints)
    })
  }, [sampleKey, current.latestTs, current.netIn, current.netOut])

  const maxVal = Math.max(...history.map(h => Math.max(h.in, h.out)), 1)
  const padY = 2.5
  const innerH = 40 - padY * 2
  const toY = (v: number) => 40 - padY - (v / maxVal) * innerH

  // SVG path generators
  const linePath = (data: number[]) => {
    if (data.length < 2) return ''
    const w = 100
    const step = w / (data.length - 1)
    return data.map((v, i) => {
      const x = i * step
      const y = toY(v)
      return `${i === 0 ? 'M' : 'L'} ${x} ${y}`
    }).join(' ')
  }

  const areaPath = (data: number[]) => {
    const line = linePath(data)
    if (!line) return ''
    const w = 100
    const bottom = 40 - padY
    return `${line} L ${w} ${bottom} L 0 ${bottom} Z`
  }

  const inData = history.map(h => h.in)
  const outData = history.map(h => h.out)

  const len = history.length
  const hovered = hoverIdx != null ? history[hoverIdx] : undefined
  const hoverX = hoverIdx != null && len > 1 ? (hoverIdx / (len - 1)) * 100 : 0
  const pickIdx = (clientX: number, el: HTMLDivElement) => {
    if (len < 2) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = (clientX - rect.left) / rect.width
    setHoverIdx(Math.max(0, Math.min(len - 1, Math.round(ratio * (len - 1)))))
  }

  return (
    <div className="card-glass rounded-xl px-4 py-3 relative panel-arch">
      <div className="flex items-center gap-2 mb-3">
        <TrendingUp className="h-3.5 w-3.5 text-primary shrink-0" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          实时带宽
        </span>
      </div>

      <div className="flex items-center gap-4 mb-3">
        <div className="flex items-center gap-2">
          <ArrowDown className="h-3 w-3 text-cyan-600 dark:text-cyan-400 shrink-0" />
          <span className="font-mono font-bold text-sm text-cyan-600 dark:text-cyan-400">{bytes(current.netIn)}/s</span>
        </div>
        <div className="flex items-center gap-2">
          <ArrowUp className="h-3 w-3 text-orange-600 dark:text-orange-400 shrink-0" />
          <span className="font-mono font-bold text-sm text-orange-600 dark:text-orange-400">{bytes(current.netOut)}/s</span>
        </div>
      </div>

      {/* Mini SVG chart + 鼠标/触控 tooltip */}
      <div
        className="relative h-10 w-full"
        onMouseMove={e => pickIdx(e.clientX, e.currentTarget)}
        onMouseLeave={() => setHoverIdx(null)}
        onTouchStart={e => {
          const t = e.touches[0]
          if (t) pickIdx(t.clientX, e.currentTarget)
        }}
        onTouchMove={e => {
          const t = e.touches[0]
          if (t) pickIdx(t.clientX, e.currentTarget)
        }}
        onTouchEnd={() => setHoverIdx(null)}
        onTouchCancel={() => setHoverIdx(null)}
      >
        <svg viewBox="0 0 100 40" className="w-full h-full" preserveAspectRatio="none">
          {/* In area */}
          <path d={areaPath(inData)} fill="hsl(189, 94%, 43%)" fillOpacity="0.1" />
          <path d={linePath(inData)} fill="none" stroke="hsl(189, 94%, 43%)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {/* Out area */}
          <path d={areaPath(outData)} fill="hsl(25, 95%, 53%)" fillOpacity="0.1" />
          <path d={linePath(outData)} fill="none" stroke="hsl(25, 95%, 53%)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {/* Hover 指示 */}
          {hovered && (
            <>
              <line x1={hoverX} y1={padY} x2={hoverX} y2={40 - padY} stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground/50" />
              <circle cx={hoverX} cy={toY(hovered.in)} r="1.8" fill="hsl(189, 94%, 43%)" />
              <circle cx={hoverX} cy={toY(hovered.out)} r="1.8" fill="hsl(25, 95%, 53%)" />
            </>
          )}
        </svg>
        {hovered && (
          <div
            className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border/60 bg-popover/95 px-2 py-1 text-[10px] font-mono shadow-lg whitespace-nowrap"
            style={{ left: `${Math.min(92, Math.max(8, hoverX))}%` }}
          >
            <div className="text-cyan-600 dark:text-cyan-400">↓ {bytes(hovered.in)}/s</div>
            <div className="text-orange-600 dark:text-orange-400">↑ {bytes(hovered.out)}/s</div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-2 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-cyan-500" />
          入站
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-orange-500" />
          出站
        </span>
        <span className="ml-auto font-mono">
          {history.length} 采样点
        </span>
      </div>
    </div>
  )
}
