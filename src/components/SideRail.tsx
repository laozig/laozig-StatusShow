import { memo, useEffect, useState, type ComponentType } from 'react'
import { Activity, ArrowDownUp, Server, Globe } from 'lucide-react'
import { bytes } from '../utils/format'
import { cn } from '../utils/cn'
import { useAppearance } from '../hooks/useAppearance'
import { useMediaQuery } from '../hooks/useMediaQuery'
import type { FleetStats } from '../utils/fleet'
import type { PoolConnectionState } from '../api/pool'

function useClock(enabled: boolean) {
  const [t, setT] = useState(() => new Date())
  useEffect(() => {
    if (!enabled) return
    let hidden = document.visibilityState !== 'visible'
    const onVisible = () => {
      hidden = document.visibilityState !== 'visible'
      if (!hidden) setT(new Date())
    }
    document.addEventListener('visibilitychange', onVisible)
    const id = setInterval(() => {
      if (hidden) return
      setT(new Date())
    }, 1000)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled])
  return t
}

const RAIL_CONN: Record<PoolConnectionState, { label: string; cls: string }> = {
  connected: { label: 'LIVE', cls: 'text-emerald-600 dark:text-emerald-400' },
  degraded: { label: '降级', cls: 'text-amber-600 dark:text-amber-400' },
  reconnecting: { label: '重连', cls: 'text-rose-600 dark:text-rose-400' },
  connecting: { label: '连接', cls: 'text-sky-600 dark:text-sky-400' },
}

/**
 * 超宽屏(≥1750px)两侧空白处的装饰 + 实时迷你信息。
 * 窄屏完全不挂载 DOM 与 1s 时钟定时器，零运行时开销。
 */
export const SideRail = memo(function SideRail({
  stats,
  connectionState = 'connected',
}: {
  stats: FleetStats
  connectionState?: PoolConnectionState
}) {
  const wide = useMediaQuery('(min-width: 1750px)')
  const { preset } = useAppearance()
  const clock = useClock(wide && stats.total > 0)

  if (!wide || stats.total === 0) return null

  const antique = preset === 'antique'
  const conn = RAIL_CONN[connectionState]

  return (
    <>
      {/* 左:竖排品牌 + 数据流线(古朴主题让位给左侧统计栏,隐藏)*/}
      {!antique && (
        <div className="flex fixed left-3 top-1/2 -translate-y-1/2 z-20 flex-col items-center gap-4 pointer-events-none select-none">
          <div className="h-28 w-px bg-gradient-to-b from-transparent via-primary/60 to-transparent animate-pulse-glow" />
          <div
            className="text-[11px] font-mono tracking-[0.35em] text-muted-foreground/70 uppercase"
            style={{ writingMode: 'vertical-rl' }}
          >
            LAOZIG&nbsp;·&nbsp;STATUS
          </div>
          <div className="h-28 w-px bg-gradient-to-b from-transparent via-primary/60 to-transparent animate-pulse-glow" />
        </div>
      )}

      {/* 实时迷你统计 + 时钟:默认贴右;古朴主题贴左(把右侧让给诗句)*/}
      <div
        className={cn(
          'flex fixed top-1/2 -translate-y-1/2 z-20 flex-col gap-2 w-14',
          antique ? 'left-3' : 'right-3',
        )}
      >
        <RailStat icon={Server} value={String(stats.total)} label="节点" />
        <RailStat icon={Activity} value={String(stats.online)} label="在线" tone="text-emerald-600 dark:text-emerald-400" />
        <RailStat icon={Globe} value={String(stats.countries)} label="地区" />
        <RailStat icon={ArrowDownUp} value={bytes(stats.netIn + stats.netOut)} label="/s" small />
        <div className="card-glass rounded-xl px-1 py-2 text-center">
          <div className="font-mono text-[10px] tabular-nums text-primary leading-tight">
            {clock.toLocaleTimeString('en-GB')}
          </div>
          <div className={cn('text-[8px] mt-0.5 font-medium', conn.cls)}>{conn.label}</div>
        </div>
      </div>
    </>
  )
})

function RailStat({
  icon: Icon, value, label, tone, small,
}: {
  icon: ComponentType<{ className?: string }>
  value: string
  label: string
  tone?: string
  small?: boolean
}) {
  return (
    <div className="card-glass rounded-xl px-1 py-2 flex flex-col items-center gap-0.5" title={`${label} ${value}`}>
      <Icon className={cn('h-3.5 w-3.5', tone ?? 'text-muted-foreground')} />
      <div className={cn('font-mono font-bold tabular-nums truncate max-w-full', small ? 'text-[9px]' : 'text-sm', tone)}>
        {value}
      </div>
      <div className="text-[8px] text-muted-foreground">{label}</div>
    </div>
  )
}
