import { memo } from 'react'
import { bytes } from '../utils/format'
import type { FleetStats } from '../utils/fleet'

interface Props {
  stats: FleetStats
}

export const LiveTicker = memo(function LiveTicker({ stats }: Props) {
  if (stats.total === 0) return null

  const parts = [
    `🟢 ${stats.online}/${stats.total} 在线`,
    `↓ ${bytes(stats.netIn)}/s`,
    `↑ ${bytes(stats.netOut)}/s`,
    `总计 ↑↓ ${bytes(stats.netIn + stats.netOut)}/s`,
  ]
  if (stats.expired > 0) parts.push(`⚠️ ${stats.expired} 台已过期`)
  if (stats.expiryWarning > 0) parts.push(`⏰ ${stats.expiryWarning} 台即将到期`)

  const tickerText = parts.join('    ·    ')
  const track = (
    <span className="inline-flex shrink-0 items-center">
      {[0, 1, 2, 3].map(i => (
        <span key={i} className="pr-10">
          {tickerText}    ·
        </span>
      ))}
    </span>
  )

  return (
    <div
      tabIndex={0}
      aria-label="实时状态滚动条"
      className="overflow-hidden border-b border-border/30 bg-background/30 backdrop-blur-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <div className="max-w-7xl mx-auto">
        <div className="relative py-1.5">
          <div
            className="flex whitespace-nowrap font-mono text-[11px] text-muted-foreground animate-marquee"
            style={{ width: 'max-content' }}
          >
            {track}
            <span aria-hidden className="inline-flex shrink-0 items-center">
              {[0, 1, 2, 3].map(i => (
                <span key={i} className="pr-10">
                  {tickerText}    ·
                </span>
              ))}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
})
