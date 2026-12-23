// laozig 探针 · 离线 Service Worker(手写,无需构建插件)
// 策略:
// - 导航与 config.json / nodeget-theme.json: network-first,离线回退缓存(保障 PWA 离线可用)
// - /assets/* 带内容哈希的构建产物: cache-first(免去无谓的后台重复校验)
// - 其余同源静态资源: stale-while-revalidate
// - 跨域(字体/旗帜/汇率/WebSocket)与敏感/清单文件一律直连不拦截
const CACHE = 'laozig-v__SW_VERSION__'
const SHELL = ['./', './index.html', './logo.png', './manifest.webmanifest']
const BYPASS_PATH = /(?:^|\/)(?:config\.real|nodeget-theme-files)\.json$/
const NETWORK_FIRST_PATH = /(?:^|\/)(?:config|nodeget-theme)\.json$/
const IMMUTABLE_ASSET = /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|svg|png|webp)$/

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (BYPASS_PATH.test(url.pathname)) return

  // 导航:优先网络,成功时同步刷新壳缓存,离线回退 index.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put('./index.html', copy))
          }
          return res
        })
        .catch(() =>
          caches.match('./index.html').then(r => r || new Response('Offline', { status: 503, statusText: 'Offline' })),
        ),
    )
    return
  }

  // 配置与主题清单:network-first,离线时回退上次成功缓存(按不含查询串的 pathname 存取)
  if (NETWORK_FIRST_PATH.test(url.pathname)) {
    const cacheKey = url.origin + url.pathname
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(cacheKey, copy))
          }
          return res
        })
        .catch(() =>
          caches.match(cacheKey).then(r => r || new Response('Offline', { status: 503, statusText: 'Offline' })),
        ),
    )
    return
  }

  if (url.search !== '') return

  // 带内容哈希的构建分包:cache-first
  if (IMMUTABLE_ASSET.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(cached => {
        if (cached) return cached
        return fetch(req)
          .then(res => {
            if (res && res.status === 200 && res.type === 'basic') {
              const copy = res.clone()
              caches.open(CACHE).then(c => c.put(req, copy))
            }
            return res
          })
          .catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }))
      }),
    )
    return
  }

  // 其余同源静态资源:stale-while-revalidate
  e.respondWith(
    caches.match(req).then(cached => {
      const net = fetch(req)
        .then(res => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(req, copy))
          }
          return res
        })
        .catch(() => cached || new Response('Offline', { status: 503, statusText: 'Offline' }))
      return cached || net
    }),
  )
})
