import { type HTMLAttributes, forwardRef } from 'react'
import { cn } from '../../utils/cn'

type Props = HTMLAttributes<HTMLDivElement> & {
  value?: number | null
  max?: number
  indicatorClassName?: string
}

export const Progress = forwardRef<HTMLDivElement, Props>(
  ({ className, value, max = 100, indicatorClassName, ...props }, ref) => {
    const safeMax = Number.isFinite(max) && max > 0 ? max : 100
    const raw = typeof value === 'number' && Number.isFinite(value) ? value : 0
    const clamped = Math.max(0, Math.min(safeMax, raw))
    const pct = (clamped / safeMax) * 100

    return (
      <div
        ref={ref}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Math.round(clamped)}
        className={cn('relative h-2 w-full overflow-hidden rounded-full bg-secondary', className)}
        {...props}
      >
        <div
          className={cn('h-full w-full flex-1 bg-primary transition-transform duration-300', indicatorClassName)}
          style={{ transform: `translateX(-${100 - pct}%)` }}
        />
      </div>
    )
  },
)
Progress.displayName = 'Progress'
