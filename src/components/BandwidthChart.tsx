import { memo, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, TrendingUp } from 'lucide-react'
import { bytes } from '../utils/format'
import type { FleetStats } from '../utils/fleet'

interface Props {
  stats: FleetStats
}

interface Sample {
  t: number
  in: number
  out: number
}

const MAX_POINTS = 30
const PAD_Y = 2.5
const INNER_H = 40 - PAD_Y * 2

export const BandwidthChart = memo(function BandwidthChart({ stats }: Props) {
  const [history, setHistory] = useState<Sample[]>([])
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const { netIn, netOut, latestTs } = stats

  // 结合在线节点最新上报时间戳:即使带宽平稳(如恒定 0 B/s),新轮询到来仍追加时间点
  useEffect(() => {
    if (latestTs === 0 && netIn === 0 && netOut === 0) return
    const t = latestTs || Date.now()
    setHistory(prev => {
      const last = prev[prev.length - 1]
      if (last && last.t === t && last.in === netIn && last.out === netOut) {
        return prev
      }
      return [...prev, { t, in: netIn, out: netOut }].slice(-MAX_POINTS)
    })
  }, [latestTs, netIn, netOut])

  const { maxVal, inLine, inArea, outLine, outArea } = useMemo(() => {
    const maxV = Math.max(...history.map(h => Math.max(h.in, h.out)), 1)
    const toY = (v: number) => 40 - PAD_Y - (v / maxV) * INNER_H
    const makeLine = (vals: number[]) => {
      if (vals.length < 2) return ''
      const step = 100 / (vals.length - 1)
      return vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(2)} ${toY(v).toFixed(2)}`).join(' ')
    }
    const makeArea = (line: string) => {
      if (!line) return ''
      const bottom = (40 - PAD_Y).toFixed(2)
      return `${line} L 100 ${bottom} L 0 ${bottom} Z`
    }
    const iLine = makeLine(history.map(h => h.in))
    const oLine = makeLine(history.map(h => h.out))
    return {
      maxVal: maxV,
      inLine: iLine,
      inArea: makeArea(iLine),
      outLine: oLine,
      outArea: makeArea(oLine),
    }
  }, [history])

  const toY = (v: number) => 40 - PAD_Y - (v / maxVal) * INNER_H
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
          <span className="font-mono font-bold text-sm text-cyan-600 dark:text-cyan-400">{bytes(netIn)}/s</span>
        </div>
        <div className="flex items-center gap-2">
          <ArrowUp className="h-3 w-3 text-orange-600 dark:text-orange-400 shrink-0" />
          <span className="font-mono font-bold text-sm text-orange-600 dark:text-orange-400">{bytes(netOut)}/s</span>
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
          <path d={inArea} fill="hsl(189, 94%, 43%)" fillOpacity="0.1" />
          <path d={inLine} fill="none" stroke="hsl(189, 94%, 43%)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <path d={outArea} fill="hsl(25, 95%, 53%)" fillOpacity="0.1" />
          <path d={outLine} fill="none" stroke="hsl(25, 95%, 53%)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {hovered && (
            <>
              <line x1={hoverX} y1={PAD_Y} x2={hoverX} y2={40 - PAD_Y} stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground/50" />
              <circle cx={hoverX} cy={toY(hovered.in)} r="1.8" fill="hsl(189, 94%, 43%)" />
              <circle cx={hoverX} cy={toY(hovered.out)} r="1.8" fill="hsl(25, 95%, 53%)" />
            </>
          )}
        </svg>
        {hovered && (
          <div
            className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border/60 bg-popover/95 px-2 py-1 text-[10px] font-mono shadow-lg whitespace-nowrap"
            style={{ left: `${Math.min(82, Math.max(18, hoverX))}%` }}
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
})
