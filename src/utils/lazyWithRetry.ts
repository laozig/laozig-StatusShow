import { lazy, type ComponentType } from 'react'

const RELOAD_FLAG = 'nodeget.chunk_reload_at'
const RELOAD_COOLDOWN_MS = 15_000

/**
 * 包装 React.lazy：发布新版后旧标签页按旧 hash 拉取懒加载分包失败时，自动刷新一次恢复；
 * 15 秒内已刷新过则不再循环刷新，交由 ErrorBoundary 兜底提示。
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(() =>
    factory().catch(err => {
      try {
        const last = Number(sessionStorage.getItem(RELOAD_FLAG) || '0')
        const now = Date.now()
        if (!last || now - last > RELOAD_COOLDOWN_MS) {
          sessionStorage.setItem(RELOAD_FLAG, String(now))
          window.location.reload()
          return new Promise<{ default: T }>(() => {})
        }
      } catch {
        // ignore storage errors
      }
      throw err
    }),
  )
}
