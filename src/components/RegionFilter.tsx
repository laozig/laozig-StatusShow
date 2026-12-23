import { memo, type ReactNode } from 'react'
import { cn } from '../utils/cn'
import { Flag } from './Flag'

interface Props {
  regions: { code: string; count: number }[]
  total: number
  active: string | null
  onChange: (code: string | null) => void
}

export const RegionFilter = memo(function RegionFilter({ regions, total, active, onChange }: Props) {
  if (regions.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="按地区筛选">
      <Chip selected={active === null} onClick={() => onChange(null)}>
        <span>全部</span>
        <span className="text-[10px] opacity-70">{total}</span>
      </Chip>
      {regions.map(r => (
        <Chip key={r.code} selected={active === r.code} onClick={() => onChange(r.code)}>
          <Flag code={r.code} className="w-4 h-3" />
          <span>{r.code}</span>
          <span className="text-[10px] opacity-70">{r.count}</span>
        </Chip>
      ))}
    </div>
  )
})

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-card text-foreground/80 border-border hover:bg-accent hover:text-accent-foreground',
      )}
    >
      {children}
    </button>
  )
}
