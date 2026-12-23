import { forwardRef } from 'react'
import { Search as SearchIcon, X } from 'lucide-react'
import { Input } from './ui/input'
import { cn } from '../utils/cn'

interface Props {
  value: string
  onChange: (v: string) => void
  className?: string
  autoFocus?: boolean
  tabIndex?: number
}

export const Search = forwardRef<HTMLInputElement, Props>(
  ({ value, onChange, className, autoFocus, tabIndex }, ref) => (
    <div className={cn('relative w-44 xl:w-56', className)}>
      <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      <Input
        ref={ref}
        type="text"
        inputMode="search"
        aria-label="搜索节点"
        placeholder="搜索节点…"
        value={value}
        onChange={e => onChange(e.target.value)}
        className={cn('pl-8', value && 'pr-8')}
        autoFocus={autoFocus}
        tabIndex={tabIndex}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="清除搜索"
          tabIndex={tabIndex}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  ),
)
Search.displayName = 'Search'
