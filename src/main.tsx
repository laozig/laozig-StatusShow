import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './styles/global.css'

// 发布新版后旧页面加载失效分包时自动刷新一次恢复
window.addEventListener('vite:preloadError', event => {
  event.preventDefault()
  try {
    const key = 'nodeget.preload_reload_at'
    const last = Number(sessionStorage.getItem(key) || '0')
    const now = Date.now()
    if (!last || now - last > 15_000) {
      sessionStorage.setItem(key, String(now))
      window.location.reload()
    }
  } catch {
    // ignore storage errors
  }
})

const root = document.getElementById('root')
if (!root) throw new Error('root element missing')
createRoot(root).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)

// PWA 离线:仅生产环境注册 service worker
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
