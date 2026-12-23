import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from './components/ui/alert'
import { Button } from './components/ui/button'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useConfig } from './hooks/useConfig'
import { useNodes } from './hooks/useNodes'
import { useTrafficBilling } from './hooks/useTrafficBilling'
import { useStreamUnlocks, type StreamUnlockView } from './hooks/useStreamUnlocks'
import { useExchangeRates } from './hooks/useExchangeRates'
import { Background } from './components/Background'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { Announcement } from './components/Announcement'
import { GlobalStatusBar } from './components/GlobalStatusBar'
import { NetworkGauge } from './components/NetworkGauge'
import { LiveTicker } from './components/LiveTicker'
import { IpCard } from './components/IpCard'
import { BandwidthChart } from './components/BandwidthChart'
import { NodeCard } from './components/NodeCard'
import { NodeTable } from './components/NodeTable'
import { TagFilter } from './components/TagFilter'
import { RegionFilter } from './components/RegionFilter'
import { ToastProvider } from './components/Toast'
import { NodeStatusWatcher } from './components/NodeStatusWatcher'
import { useKeyboardShortcuts } from './components/KeyboardShortcuts'
import { Density, getDensityClass, initialDensity, saveDensity } from './components/DensityToggle'
import { NodeCompareBar, ComparePanel } from './components/NodeCompare'
import { ThemePanel } from './components/ThemePanel'
import { ContextMenu } from './components/ContextMenu'
import { SideRail } from './components/SideRail'
import { ScrollTop } from './components/ScrollTop'
import { UpdateNotice } from './components/UpdateNotice'
import { useAppearance, setAppearanceDefaults, cycleMode } from './hooks/useAppearance'
import { usePins, togglePin } from './hooks/usePins'
import { lazyWithRetry } from './utils/lazyWithRetry'
import { computeFleetStats } from './utils/fleet'
import { cn } from './utils/cn'
import { cpuLabel, deriveUsage, displayName, osLabel, virtLabel } from './utils/derive'
import { toUSD } from './utils/currency'
import type { Node, Sort, View } from './types'

const WorldMap = lazyWithRetry(() =>
  import('./components/WorldMap').then(m => ({ default: m.WorldMap })),
)
const NodeDetail = lazyWithRetry(() =>
  import('./components/NodeDetail').then(m => ({ default: m.NodeDetail })),
)
const BillingPage = lazyWithRetry(() =>
  import('./components/BillingPage').then(m => ({ default: m.BillingPage })),
)

const DEFAULT_LOGO = `${import.meta.env.BASE_URL}logo.png`
const VIEW_KEY = 'nodeget.view'
const SORT_KEY = 'nodeget.sort'
const VALID_SORTS = new Set<Sort>([
  'default', 'name', 'region', 'cpu', 'mem', 'disk', 'netIn', 'netOut', 'uptime', 'price',
])
const USAGE_SORTS = new Set<Sort>(['cpu', 'mem', 'disk', 'netIn', 'netOut', 'uptime'])
// 共享空数组：避免每次渲染对无解锁数据的节点新建 []，从而破坏 NodeCard 的 memo
const NO_UNLOCKS: StreamUnlockView[] = []

function initialView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (v === 'table' || v === 'map') return v
  } catch { /* ignore */ }
  return 'cards'
}

function initialSort(): Sort {
  try {
    const v = localStorage.getItem(SORT_KEY) as Sort | null
    if (v && VALID_SORTS.has(v)) return v
  } catch { /* ignore */ }
  return 'default'
}

function readHash() {
  const raw = window.location.hash.slice(1)
  if (!raw) return null
  try {
    return decodeURIComponent(raw) || null
  } catch {
    return raw
  }
}

const num = (v?: number) => (Number.isFinite(v) ? (v as number) : -Infinity)

function monthlyPriceUsd(n: Node): number {
  const p = n.meta?.price
  if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return -Infinity
  const usd = toUSD(p, n.meta?.priceUnit)
  const cycle = n.meta?.priceCycle
  if (cycle != null && cycle <= 0) return usd / 12
  return (usd / (cycle && cycle > 0 ? cycle : 30)) * 30
}

function toBool(v: unknown, fallback = true): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'string') return v === 'true' || v === '1'
  return fallback
}

function ModalFallback() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div className="flex items-center gap-2 text-sm text-muted-foreground font-mono">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        加载中…
      </div>
    </div>
  )
}

function AppInner() {
  const { config, error: configError } = useConfig()
  const { nodes, errors, loading, pool, now, connectionState, retry } = useNodes(config)
  const billing = useTrafficBilling(config)
  const streamUnlocks = useStreamUnlocks(config, pool)
  const fx = useExchangeRates()

  const [view, setView] = useState<View>(initialView)
  const [sort, setSort] = useState<Sort>(initialSort)
  const [query, setQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(readHash)
  const [density, setDensity] = useState<Density>(initialDensity)
  const [compareMode, setCompareMode] = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [showBilling, setShowBilling] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const searchFocusRef = useRef<(() => void) | null>(null)

  const appearance = useAppearance()
  const pins = usePins()

  // User preferences
  const prefs = config?.user_preferences
  const showDashboard = toBool(prefs?.show_dashboard, true)
  const showPrice = toBool(prefs?.show_price, true)
  const showExpire = toBool(prefs?.show_expire, true)
  const cardStyle = appearance.card
  const showParticles = toBool(prefs?.show_particles, true)
  const announcement = prefs?.announcement || ''

  // 把 NodeGet 面板里配置的主题色/卡片风格/预设主题作为默认值注入(不覆盖访客在页内的选择)
  useEffect(() => {
    setAppearanceDefaults({
      accent: typeof prefs?.accent_color === 'string' ? prefs.accent_color : undefined,
      card: typeof prefs?.card_style === 'string' ? prefs.card_style : undefined,
      preset: typeof prefs?.theme_preset === 'string' ? prefs.theme_preset : undefined,
    })
  }, [prefs?.accent_color, prefs?.card_style, prefs?.theme_preset])

  // Persistence
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view) } catch { /* ignore */ } }, [view])
  useEffect(() => { try { localStorage.setItem(SORT_KEY, sort) } catch { /* ignore */ } }, [sort])
  useEffect(() => { saveDensity(density) }, [density])

  // 动态页面标题(站名)
  useEffect(() => {
    const name = config?.user_preferences?.site_name
    if (name) document.title = name
  }, [config?.user_preferences?.site_name])

  // Hash sync
  useEffect(() => {
    const onHash = () => setSelected(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const target = selected ? `#${encodeURIComponent(selected)}` : ''
    if (window.location.hash === target) return
    if (selected) {
      // 若当前 hash 解码后已经是同一节点(仅编码形式不同),用 replaceState 规范化,避免污染历史记录
      if (readHash() === selected) {
        history.replaceState(null, '', window.location.pathname + window.location.search + target)
      } else {
        window.location.hash = encodeURIComponent(selected)
      }
    } else {
      history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }, [selected])

  // 稳定回调,避免 Navbar / ContextMenu / KeyboardShortcuts / 弹窗因内联函数失效
  const toggleSearch = useCallback(() => {
    searchFocusRef.current?.()
  }, [])

  const openNode = useCallback((uuid: string) => {
    setShowBilling(false)
    setSelected(uuid)
  }, [])

  const closeNode = useCallback(() => setSelected(null), [])

  const openBilling = useCallback(() => {
    setSelected(null)
    setShowBilling(true)
  }, [])

  const closeBilling = useCallback(() => setShowBilling(false), [])

  const openTheme = useCallback(() => setThemeOpen(true), [])
  const closeTheme = useCallback(() => setThemeOpen(false), [])

  const toggleCompare = useCallback((uuid: string) => {
    setCompareIds(prev =>
      prev.includes(uuid)
        ? prev.filter(id => id !== uuid)
        : [...prev, uuid],
    )
  }, [])

  const toggleCompareMode = useCallback(() => {
    setCompareMode(m => !m)
    setCompareIds([])
  }, [])

  const clearCompare = useCallback(() => setCompareIds([]), [])

  const exitCompare = useCallback(() => {
    setCompareMode(false)
    setCompareIds([])
  }, [])

  const contextToggleCompare = useCallback((uuid: string) => {
    setCompareMode(true)
    toggleCompare(uuid)
  }, [toggleCompare])

  const refreshPage = useCallback(() => window.location.reload(), [])

  const clearFilters = useCallback(() => {
    setQuery('')
    setActiveTag(null)
    setActiveRegion(null)
  }, [])

  // 隐藏节点不可通过 URL hash 打开详情
  const selectedNode = useMemo(() => {
    if (!selected) return null
    const n = nodes.get(selected)
    return n && !n.meta?.hidden ? n : null
  }, [selected, nodes])

  // 清理已消失或被隐藏的对比节点
  useEffect(() => {
    if (!compareIds.length) return
    setCompareIds(prev => {
      const next = prev.filter(id => {
        const n = nodes.get(id)
        return Boolean(n && !n.meta?.hidden)
      })
      return next.length === prev.length ? prev : next
    })
  }, [nodes, compareIds.length])

  useKeyboardShortcuts({
    onSearch: toggleSearch,
    onCycleTheme: cycleMode,
    onView: setView,
    onThemePanel: openTheme,
    onBilling: openBilling,
    modalOpen: Boolean(selectedNode || showBilling || themeOpen),
  })

  // 单次聚合全局统计,供 GlobalStatusBar / NetworkGauge / BandwidthChart / LiveTicker / SideRail 共享
  const fleetStats = useMemo(() => computeFleetStats(nodes), [nodes])

  // 内容稳定化 tags & regions 引用,避免每次 2s 轮询触发筛选栏重渲染
  const prevTagsRef = useRef<string[]>([])
  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const n of nodes.values()) {
      if (n.meta?.hidden) continue
      for (const t of n.meta?.tags ?? []) set.add(t)
    }
    const next = [...set].sort()
    const prev = prevTagsRef.current
    if (prev.length === next.length && prev.every((v, i) => v === next[i])) return prev
    prevTagsRef.current = next
    return next
  }, [nodes])

  const prevRegionsRef = useRef<{ list: { code: string; count: number }[]; total: number }>({ list: [], total: 0 })
  const regions = useMemo(() => {
    const map = new Map<string, number>()
    let total = 0
    for (const n of nodes.values()) {
      if (n.meta?.hidden) continue
      total++
      const code = n.meta?.region?.trim().toUpperCase()
      if (!code || !/^[A-Z]{2}$/.test(code)) continue
      map.set(code, (map.get(code) ?? 0) + 1)
    }
    const list = [...map.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
    const prev = prevRegionsRef.current
    if (
      prev.total === total &&
      prev.list.length === list.length &&
      prev.list.every((r, i) => r.code === list[i].code && r.count === list[i].count)
    ) {
      return prev
    }
    const next = { list, total }
    prevRegionsRef.current = next
    return next
  }, [nodes])

  useEffect(() => { if (activeTag && !allTags.includes(activeTag)) setActiveTag(null) }, [allTags, activeTag])
  useEffect(() => { if (activeRegion && !regions.list.some(r => r.code === activeRegion)) setActiveRegion(null) }, [regions, activeRegion])

  const priceFxVersion = sort === 'price' ? fx.version : 0

  const list = useMemo(() => {
    let arr = [...nodes.values()].filter(n => !n.meta?.hidden)
    if (activeTag) arr = arr.filter(n => n.meta?.tags?.includes(activeTag))
    if (activeRegion) arr = arr.filter(n => n.meta?.region?.trim().toUpperCase() === activeRegion)

    const q = query.trim().toLowerCase()
    if (q) {
      arr = arr.filter(n => {
        const hay = [
          n.uuid,
          n.source,
          n.meta?.name,
          n.meta?.region,
          n.meta?.virtualization,
          n.static?.system?.system_host_name,
          n.static?.system?.system_name,
          osLabel(n),
          virtLabel(n),
          cpuLabel(n),
          ...(n.meta?.tags ?? []),
        ].filter(Boolean).join(' ').toLowerCase()
        return hay.includes(q)
      })
    }

    const rank = sort === 'region' ? new Map(regions.list.map((r, i) => [r.code, i])) : null
    const usageMap = USAGE_SORTS.has(sort)
      ? new Map(arr.map(n => [n.uuid, deriveUsage(n)]))
      : null

    return arr.sort((a, b) => {
      // 置顶节点永远在前
      const ap = pins.has(a.uuid) ? 0 : 1
      const bp = pins.has(b.uuid) ? 0 : 1
      if (ap !== bp) return ap - bp
      if (a.online !== b.online) return a.online ? -1 : 1

      let cmp = 0
      if (usageMap) {
        const ua = usageMap.get(a.uuid)!
        const ub = usageMap.get(b.uuid)!
        if (sort === 'cpu') cmp = num(ub.cpu) - num(ua.cpu)
        else if (sort === 'mem') cmp = num(ub.mem) - num(ua.mem)
        else if (sort === 'disk') cmp = num(ub.disk) - num(ua.disk)
        else if (sort === 'netIn') cmp = num(ub.netIn) - num(ua.netIn)
        else if (sort === 'netOut') cmp = num(ub.netOut) - num(ua.netOut)
        else if (sort === 'uptime') cmp = num(ub.uptime) - num(ua.uptime)
      } else if (sort === 'price') {
        cmp = monthlyPriceUsd(b) - monthlyPriceUsd(a)
      } else if (sort === 'region' && rank) {
        const ar = rank.get(a.meta?.region?.trim().toUpperCase() || '') ?? Infinity
        const br = rank.get(b.meta?.region?.trim().toUpperCase() || '') ?? Infinity
        cmp = ar - br
      } else if (sort === 'default') {
        cmp = (a.meta?.order ?? 0) - (b.meta?.order ?? 0)
      }
      return cmp || displayName(a).localeCompare(displayName(b))
    })
  }, [nodes, query, activeTag, activeRegion, sort, regions, pins, priceFxVersion])

  if (configError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <Alert variant="destructive" className="max-w-lg">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>加载 config.json 失败</AlertTitle>
          <AlertDescription>{String(configError.message || configError)}</AlertDescription>
        </Alert>
      </div>
    )
  }

  if (!config) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm font-mono">Loading…</span>
        </div>
      </div>
    )
  }

  const logo = config.user_preferences.site_logo || DEFAULT_LOGO
  const hasVisibleNodes = regions.total > 0
  const empty = list.length === 0
  const filterActive = Boolean(query.trim() || activeTag || activeRegion)
  const initialLoading = loading && !hasVisibleNodes
  const hasErrors = errors.length > 0

  return (
    <div className={`min-h-screen flex flex-col ${getDensityClass(density)}`} data-view={view}>
      <Background showParticles={showParticles} />
      <NodeStatusWatcher nodes={nodes} loading={loading} />
      {hasVisibleNodes && <SideRail stats={fleetStats} connectionState={connectionState} />}

      {announcement && <Announcement text={announcement} />}

      {hasVisibleNodes && appearance.ticker && <LiveTicker stats={fleetStats} />}

      <Navbar
        siteName={config.user_preferences.site_name || 'laozig 探针'}
        logo={logo}
        query={query}
        onQuery={setQuery}
        view={view}
        onView={setView}
        sort={sort}
        onSort={setSort}
        density={density}
        onDensityChange={setDensity}
        compareMode={compareMode}
        onCompareModeChange={toggleCompareMode}
        onBilling={openBilling}
        onTheme={openTheme}
        searchFocusRef={searchFocusRef}
      />

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-6 py-3 sm:py-6 space-y-3 sm:space-y-4">
        {/* Global Status Bar */}
        {showDashboard && hasVisibleNodes && (
          <GlobalStatusBar stats={fleetStats} connectionState={connectionState} />
        )}

        {/* Network Gauge + Bandwidth Chart side by side */}
        {showDashboard && hasVisibleNodes && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <NetworkGauge stats={fleetStats} />
            <BandwidthChart stats={fleetStats} />
          </div>
        )}

        {/* IP Visitor Card */}
        <IpCard />

        {/* Compare Bar */}
        {(compareMode || compareIds.length > 0) && (
          <NodeCompareBar
            nodes={nodes}
            selected={compareIds}
            compareMode={compareMode}
            onToggle={toggleCompare}
            onClear={clearCompare}
            onExit={exitCompare}
          />
        )}

        {/* Compare Panel */}
        {compareMode && compareIds.length >= 2 && (
          <ComparePanel nodes={nodes} uuids={compareIds} />
        )}

        {/* Filters */}
        {hasVisibleNodes && <RegionFilter regions={regions.list} total={regions.total} active={activeRegion} onChange={setActiveRegion} />}
        {hasVisibleNodes && <TagFilter tags={allTags} active={activeTag} onChange={setActiveTag} />}

        {/* Errors: 置顶显著提示并支持手动重试 */}
        {hasErrors && (
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <AlertTitle className="mb-0">{errors.length} 个后端连接异常</AlertTitle>
              <Button variant="outline" size="sm" onClick={retry} className="h-7 gap-1.5 text-xs">
                <RefreshCw className="h-3 w-3" />
                重试连接
              </Button>
            </div>
            <AlertDescription>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                {errors.map((e, i) => (
                  <li key={`${e.source}-${i}`}>
                    <b>{e.source}</b>：{e.error instanceof Error ? e.error.message : String(e.error)}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {/* Loading */}
        {initialLoading && !hasErrors && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-muted-foreground py-1">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span className="text-sm font-mono animate-pulse">连接后端中…</span>
            </div>
            <SkeletonGrid />
          </div>
        )}

        {!initialLoading && empty && (
          <div className="py-20 text-center text-muted-foreground space-y-3">
            <div>{filterActive ? '没有匹配当前筛选条件的节点' : '暂无节点'}</div>
            {filterActive && (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                清除筛选
              </Button>
            )}
          </div>
        )}

        {/* Cards View */}
        {!empty && view === 'cards' && (
          <div className="node-card-grid grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 stagger-children">
            {list.map(n => {
              const selectedCompare = compareIds.includes(n.uuid)
              return (
                <div
                  key={n.uuid}
                  className={cn(
                    'animate-slide-up relative rounded-[var(--radius)]',
                    compareMode && selectedCompare && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                  )}
                  onClickCapture={
                    compareMode
                      ? e => {
                          e.preventDefault()
                          e.stopPropagation()
                          toggleCompare(n.uuid)
                        }
                      : undefined
                  }
                >
                  {compareMode && (
                    <button
                      type="button"
                      aria-pressed={selectedCompare}
                      aria-label={selectedCompare ? '取消对比' : '加入对比'}
                      onClick={e => { e.preventDefault(); e.stopPropagation(); toggleCompare(n.uuid) }}
                      className={`absolute -top-2 -right-2 z-10 w-6 h-6 rounded-full border-2 shadow-sm flex items-center justify-center text-[11px] font-bold transition-colors ${
                        selectedCompare
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'border-border bg-background/95 hover:border-primary/60'
                      }`}
                    >
                      {selectedCompare ? '✓' : '+'}
                    </button>
                  )}
                  <NodeCard
                    node={n}
                    pinned={pins.has(n.uuid)}
                    now={now}
                    cardStyle={cardStyle}
                    showPrice={showPrice}
                    showExpire={showExpire}
                    billing={billing.get(n.uuid)}
                    unlocks={streamUnlocks.get(n.uuid) ?? NO_UNLOCKS}
                  />
                </div>
              )
            })}
          </div>
        )}

        {/* Table View */}
        {!empty && view === 'table' && (
          <NodeTable
            nodes={list}
            onOpen={openNode}
            billing={billing}
            showPrice={showPrice}
            now={now}
            compareMode={compareMode}
            compareIds={compareIds}
            onToggleCompare={toggleCompare}
          />
        )}

        {/* Map View */}
        {!empty && view === 'map' && (
          <ErrorBoundary compact>
            <Suspense
              fallback={
                <div className="py-24 flex items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> 加载地图中…
                </div>
              }
            >
              <WorldMap nodes={list} onOpen={openNode} />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      <Footer text={config.user_preferences.footer} repo={config.repository} dist_page={config.dist_page} />

      {selectedNode && (
        <ErrorBoundary compact>
          <Suspense fallback={<ModalFallback />}>
            <NodeDetail
              node={selectedNode}
              onClose={closeNode}
              showSource={(config.site_tokens?.length ?? 0) > 1}
              pool={pool}
              unlocks={streamUnlocks.get(selectedNode.uuid) ?? NO_UNLOCKS}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {showBilling && (
        <ErrorBoundary compact>
          <Suspense fallback={<ModalFallback />}>
            <BillingPage nodes={nodes} onClose={closeBilling} />
          </Suspense>
        </ErrorBoundary>
      )}

      <ThemePanel open={themeOpen} onClose={closeTheme} />

      <ContextMenu
        nodes={nodes}
        compareIds={compareIds}
        onOpenNode={openNode}
        onToggleCompare={contextToggleCompare}
        onTogglePin={togglePin}
        onTheme={openTheme}
        onBilling={openBilling}
        onSetView={setView}
        onRefresh={refreshPage}
      />

      <ScrollTop />
      <UpdateNotice repo={config.repository} distPage={config.dist_page} />
    </div>
  )
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
      {Array.from({ length: 10 }).map((_, i) => (
        <div
          key={i}
          className="card-glass rounded-2xl p-4 space-y-3 animate-pulse"
          style={{ animationDelay: `${i * 70}ms` }}
        >
          <div className="flex items-center gap-2">
            <div className="h-2.5 w-2.5 rounded-full bg-muted" />
            <div className="h-3 w-24 rounded bg-muted" />
            <div className="ml-auto h-4 w-5 rounded bg-muted" />
          </div>
          <div className="h-2 w-32 rounded bg-muted/60" />
          <div className="space-y-2.5 pt-1">
            {Array.from({ length: 3 }).map((_, j) => (
              <div key={j} className="h-1.5 w-full rounded-full bg-muted/50" />
            ))}
          </div>
          <div className="pt-2 border-t border-dashed border-border/40 flex gap-3">
            <div className="h-2 w-14 rounded bg-muted/50" />
            <div className="h-2 w-14 rounded bg-muted/50" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  )
}
