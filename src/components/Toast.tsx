import { useEffect, useRef, useState, createContext, useContext, useCallback, type ReactNode } from 'react'
import { X, Wifi, WifiOff, AlertCircle, Info } from 'lucide-react'
import { cn } from '../utils/cn'

interface Toast {
  id: number
  type: 'success' | 'error' | 'info' | 'warning'
  title: string
  message?: string
}

interface ToastContextType {
  addToast: (t: Omit<Toast, 'id'>) => void
}

const ToastContext = createContext<ToastContextType>({ addToast: () => {} })

export function useToast() {
  return useContext(ToastContext)
}

let toastSeq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) clearTimeout(timer)
      timersRef.current.clear()
    }
  }, [])

  const remove = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer != null) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts(prev => prev.filter(x => x.id !== id))
  }, [])

  const addToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastSeq
    setToasts(prev => {
      const next = [...prev, { ...t, id }]
      while (next.length > 5) {
        const evicted = next.shift()
        if (evicted) {
          const timer = timersRef.current.get(evicted.id)
          if (timer != null) {
            clearTimeout(timer)
            timersRef.current.delete(evicted.id)
          }
        }
      }
      return next
    })
    const timer = setTimeout(() => {
      timersRef.current.delete(id)
      setToasts(prev => prev.filter(x => x.id !== id))
    }, 5000)
    timersRef.current.set(id, timer)
  }, [])

  const icons = {
    success: <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
    error: <WifiOff className="h-4 w-4 text-red-600 dark:text-red-400" />,
    info: <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
    warning: <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  }

  const bgColors = {
    success: 'border-emerald-500/30',
    error: 'border-red-500/30',
    info: 'border-blue-500/30',
    warning: 'border-amber-500/30',
  }

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div
        role="region"
        aria-live="polite"
        aria-label="通知"
        className="fixed top-16 right-4 z-[100] flex flex-col gap-2 max-w-[min(20rem,calc(100vw-2rem))] pointer-events-none"
      >
        {toasts.map(t => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto bg-popover/95 backdrop-blur-xl text-popover-foreground shadow-lg rounded-lg px-3 py-2.5 flex items-start gap-2 animate-slide-up border',
              bgColors[t.type],
            )}
          >
            <div className="mt-0.5 shrink-0">{icons[t.type]}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">{t.title}</div>
              {t.message && (
                <div className="text-xs text-muted-foreground mt-0.5 truncate">{t.message}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(t.id)}
              aria-label="关闭通知"
              className="shrink-0 p-1 -m-0.5 rounded hover:bg-muted/60 hover:opacity-80 transition-opacity"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
