import { memo } from 'react'
import { ArrowDown, ArrowUp, Globe, TrendingUp, TrendingDown } from 'lucide-react'
import { bytes } from '../utils/format'
import type { FleetStats } from '../utils/fleet'

interface Props {
  stats: FleetStats
}

export const NetworkGauge = memo(function NetworkGauge({ stats }: Props) {
  return (
    <div className="card-glass rounded-xl px-4 py-3 relative panel-arch">
      <div className="flex items-center gap-2 mb-2">
        <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          网络吞吐量
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3">
        <StatCell
          icon={<ArrowDown className="h-3 w-3 text-cyan-600 dark:text-cyan-400 shrink-0" />}
          label="实时入站"
          value={`${bytes(stats.netIn)}/s`}
          color="text-cyan-600 dark:text-cyan-400"
        />
        <StatCell
          icon={<ArrowUp className="h-3 w-3 text-orange-600 dark:text-orange-400 shrink-0" />}
          label="实时出站"
          value={`${bytes(stats.netOut)}/s`}
          color="text-orange-600 dark:text-orange-400"
        />
        <StatCell
          icon={<TrendingUp className="h-3 w-3 text-violet-600 dark:text-violet-400 shrink-0" />}
          label="累计入站"
          value={bytes(stats.totalRecv)}
          color="text-violet-600 dark:text-violet-400"
        />
        <StatCell
          icon={<TrendingDown className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
          label="累计出站"
          value={bytes(stats.totalTrans)}
          color="text-emerald-600 dark:text-emerald-400"
        />
      </div>

      {/* Total traffic bar */}
      <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">总累计流量</span>
        <span className="font-mono font-bold text-primary">
          {bytes(stats.totalTraffic)}
        </span>
      </div>
    </div>
  )
})

function StatCell({
  icon, label, value, color,
}: {
  icon: React.ReactNode
  label: string
  value: string
  color: string
}) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="text-[10px] text-muted-foreground">{label}</div>
        <div className={`font-mono font-bold text-sm truncate ${color}`} title={value}>{value}</div>
      </div>
    </div>
  )
}
