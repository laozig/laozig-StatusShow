import { memo, useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { cn } from '../utils/cn'

/** 滚动超过一屏后出现的「回到顶部」悬浮按钮 */
export const ScrollTop = memo(function ScrollTop() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 600)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const scrollUp = () => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      onClick={scrollUp}
      aria-label="回到顶部"
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      title="回到顶部"
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
      className={cn(
        'fixed bottom-5 right-5 z-40 h-10 w-10 rounded-full bg-popover/90 backdrop-blur-md border border-border/60 flex items-center justify-center text-primary shadow-lg transition-all duration-300 hover:scale-110 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none',
      )}
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  )
})
