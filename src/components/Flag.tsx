import { memo, useEffect, useState } from 'react'
import { cn } from '../utils/cn'

export const Flag = memo(function Flag({ code, className }: { code?: string | null; className?: string }) {
  const c = code?.trim().toUpperCase() || ''
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [c])

  if (!/^[A-Z]{2}$/.test(c)) return null
  if (failed) {
    return (
      <span
        title={c}
        className={cn(
          'inline-flex items-center justify-center rounded-[2px] bg-muted px-1 h-3.5 text-[9px] font-mono font-semibold text-muted-foreground leading-none',
          className,
        )}
      >
        {c}
      </span>
    )
  }
  return (
    <img
      src={`https://flagcdn.com/${c.toLowerCase()}.svg`}
      alt={c}
      title={c}
      width={20}
      height={14}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('inline-block w-5 h-3.5 rounded-[1px] object-cover shadow-sm', className)}
    />
  )
})
