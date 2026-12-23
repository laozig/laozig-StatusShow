import { memo } from 'react'
import { Activity, WifiOff, ArrowDown, ArrowUp, Zap } from 'lucide-react'
import { bytes } from '../utils/format'
import { cn } from '../utils/cn'
import type { FleetStats } from '../utils/fleet'
import type { PoolConnectionState } from '../api/pool'

interface Props {
  stats: FleetStats
  connectionState?: PoolConnectionState
}

const CONN_META: Record<PoolConnectionState, { label: string; dot: string; ping?: string; text: string }> = {
  connected: { label: 'LIVE', dot: 'bg-emerald-500', ping: 'bg-emerald-400', text: 'text-muted-foreground' },
  degraded: { label: '部分异常', dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
  reconnecting: { label: '重连中', dot: 'bg-rose-500', ping: 'bg-rose-400', text: 'text-rose-600 dark:text-rose-400' },
  connecting: { label: '连接中', dot: 'bg-sky-500', ping: 'bg-sky-400', text: 'text-sky-600 dark:text-sky-400' },
}

export const GlobalStatusBar = memo(function GlobalStatusBar({ stats, connectionState = 'connected' }: Props) {
  if (stats.total === 0) return null

  const healthColor = stats.health >= 90
    ? 'text-emerald-600 dark:text-emerald-400'
    : stats.health >= 70
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400'

  const healthBg = stats.health >= 90
    ? 'bg-emerald-500/10'
    : stats.health >= 70
      ? 'bg-amber-500/10'
      : 'bg-red-500/10'

  const conn = CONN_META[connectionState]

  return (
    <div className="card-glass rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-4 text-xs font-mono overflow-x-auto">
      {/* Health indicator */}
      <div className={cn('flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg shrink-0', healthBg)}>
        <Zap className={cn('h-3 sm:h-3.5 w-3 sm:w-3.5', healthColor)} />
        <span className={cn('font-bold', healthColor)}>
          {stats.health.toFixed(0)}%
        </span>
        <span className="text-muted-foreground hidden sm:inline">健康度</span>
      </div>

      {/* Divider */}
      <div className="w-px h-4 sm:h-5 bg-border shrink-0 hidden sm:block" />

      {/* Online/Offline */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Activity className="h-3 w-3" />
          {stats.online}
        </span>
        <span className="text-muted-foreground">/</span>
        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
          <WifiOff className="h-3 w-3" />
          {stats.offline}
        </span>
      </div>

      <div className="w-px h-4 sm:h-5 bg-border shrink-0 hidden sm:block" />

      {/* Network speed */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400">
          <ArrowDown className="h-3 w-3" />
          {bytes(stats.netIn)}/s
        </span>
        <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
          <ArrowUp className="h-3 w-3" />
          {bytes(stats.netOut)}/s
        </span>
      </div>

      {/* Total throughput - hide on mobile */}
      <div className="hidden sm:contents">
        <div className="w-px h-5 bg-border shrink-0" />
        <span className="text-muted-foreground shrink-0">
          ↑↓ {bytes(stats.netIn + stats.netOut)}/s
        </span>
      </div>

      {/* Real connection indicator */}
      <div className="ml-auto flex items-center gap-1.5 shrink-0">
        <span className="relative flex h-2 w-2">
          {conn.ping && (
            <span className={cn('animate-ping absolute inline-flex h-full w-full rounded-full opacity-75', conn.ping)} />
          )}
          <span className={cn('relative inline-flex rounded-full h-2 w-2', conn.dot)} />
        </span>
        <span className={conn.text}>{conn.label}</span>
      </div>
    </div>
  )
})
