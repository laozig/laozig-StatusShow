import { memo, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import {
  Eye, Copy, Hash, GitCompareArrows, RefreshCw, LayoutGrid, Table as TableIcon,
  Globe, Coins, Palette, ArrowUp, Maximize, Pin, PinOff,
} from 'lucide-react'
import { useToast } from './Toast'
import { displayName } from '../utils/derive'
import { isPinned } from '../hooks/usePins'
import { cn } from '../utils/cn'
import type { Node, View } from '../types'

interface Props {
  nodes: Map<string, Node>
  compareIds?: string[]
  onOpenNode: (uuid: string) => void
  onToggleCompare: (uuid: string) => void
  onTogglePin: (uuid: string) => void
  onTheme: () => void
  onBilling: () => void
  onSetView: (v: View) => void
  onRefresh: () => void
}

interface MenuEntry {
  kind: 'item' | 'divider' | 'label'
  label?: string
  icon?: ComponentType<{ className?: string }>
  onClick?: () => void
}

interface MenuState {
  x: number
  y: number
  uuid: string | null
}

function isFullscreen() {
  return typeof document !== 'undefined' && !!document.fullscreenElement
}

function toggleFullscreen() {
  if (isFullscreen()) document.exitFullscreen?.().catch(() => {})
  else document.documentElement.requestFullscreen?.().catch(() => {})
}

function scrollToTopSmooth() {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export const ContextMenu = memo(function ContextMenu({
  nodes,
  compareIds = [],
  onOpenNode,
  onToggleCompare,
  onTogglePin,
  onTheme,
  onBilling,
  onSetView,
  onRefresh,
}: Props) {
  const [state, setState] = useState<MenuState | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const openRef = useRef(false)
  openRef.current = Boolean(state)
  const toast = useToast()

  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      // Shift+右键、选中文本、输入框或外部链接时保留浏览器原生右键菜单
      if (e.shiftKey) return
      const sel = window.getSelection?.()?.toString().trim()
      if (sel) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"], a[target="_blank"]')) return
      e.preventDefault()
      const el = target?.closest('[data-node-uuid]') as HTMLElement | null
      setPos(null)
      setState({ x: e.clientX, y: e.clientY, uuid: el?.getAttribute('data-node-uuid') ?? null })
    }
    const close = () => setState(null)
    const onScroll = (e: Event) => {
      if (e.target instanceof globalThis.Node && ref.current?.contains(e.target)) return
      setState(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openRef.current) {
        e.preventDefault()
        e.stopPropagation()
        setState(null)
      }
    }
    document.addEventListener('contextmenu', onCtx)
    document.addEventListener('click', close)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('contextmenu', onCtx)
      document.removeEventListener('click', close)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])

  useLayoutEffect(() => {
    if (!state || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(state.x, window.innerWidth - rect.width - 8))
    const top = Math.max(8, Math.min(state.y, window.innerHeight - rect.height - 8))
    setPos({ left, top })
  }, [state])

  if (!state) return null

  const node = state.uuid ? nodes.get(state.uuid) ?? null : null
  const dismiss = () => setState(null)

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.addToast({ type: 'success', title: '已复制', message: what }),
      () => toast.addToast({ type: 'error', title: '复制失败' }),
    )
    dismiss()
  }

  const entries: MenuEntry[] = []
  if (node) {
    const pinned = isPinned(node.uuid)
    const inCompare = compareIds.includes(node.uuid)
    entries.push({ kind: 'label', label: displayName(node) })
    entries.push({ kind: 'item', label: '打开详情', icon: Eye, onClick: () => { onOpenNode(node.uuid); dismiss() } })
    entries.push({ kind: 'item', label: pinned ? '取消置顶' : '置顶', icon: pinned ? PinOff : Pin, onClick: () => { onTogglePin(node.uuid); dismiss() } })
    entries.push({ kind: 'item', label: inCompare ? '移出对比' : '加入对比', icon: GitCompareArrows, onClick: () => { onToggleCompare(node.uuid); dismiss() } })
    entries.push({ kind: 'item', label: '复制名称', icon: Copy, onClick: () => copy(displayName(node), displayName(node)) })
    entries.push({ kind: 'item', label: '复制 UUID', icon: Hash, onClick: () => copy(node.uuid, node.uuid) })
    entries.push({ kind: 'divider' })
  }
  entries.push({ kind: 'item', label: '刷新数据', icon: RefreshCw, onClick: () => { onRefresh(); dismiss() } })
  entries.push({ kind: 'item', label: '卡片视图', icon: LayoutGrid, onClick: () => { onSetView('cards'); dismiss() } })
  entries.push({ kind: 'item', label: '表格视图', icon: TableIcon, onClick: () => { onSetView('table'); dismiss() } })
  entries.push({ kind: 'item', label: '地图视图', icon: Globe, onClick: () => { onSetView('map'); dismiss() } })
  entries.push({ kind: 'divider' })
  entries.push({ kind: 'item', label: '费用统计', icon: Coins, onClick: () => { onBilling(); dismiss() } })
  entries.push({ kind: 'item', label: '主题外观', icon: Palette, onClick: () => { onTheme(); dismiss() } })
  entries.push({ kind: 'divider' })
  entries.push({ kind: 'item', label: '回到顶部', icon: ArrowUp, onClick: () => { scrollToTopSmooth(); dismiss() } })
  entries.push({ kind: 'item', label: isFullscreen() ? '退出全屏' : '全屏显示', icon: Maximize, onClick: () => { toggleFullscreen(); dismiss() } })

  // 视口内夹取定位(首帧估算,layoutEffect 按真实宽高修正)
  const MENU_W = 200
  const estH = entries.reduce((h, e) => h + (e.kind === 'divider' ? 9 : e.kind === 'label' ? 28 : 32), 8)
  const fallbackLeft = Math.max(8, Math.min(state.x, window.innerWidth - MENU_W - 8))
  const fallbackTop = Math.max(8, Math.min(state.y, window.innerHeight - estH - 8))
  const left = pos?.left ?? fallbackLeft
  const top = pos?.top ?? fallbackTop

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="快捷操作"
      className="fixed z-[80] min-w-[190px] max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-border/60 bg-popover/95 backdrop-blur-xl shadow-2xl py-1.5 animate-in fade-in zoom-in-95 duration-100 origin-top-left"
      style={{ left, top }}
      onClick={e => e.stopPropagation()}
      onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}
    >
      {entries.map((e, i) => {
        if (e.kind === 'divider') return <div key={i} role="separator" className="my-1 h-px bg-border/50" />
        if (e.kind === 'label') {
          return (
            <div key={i} className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground truncate max-w-[220px]">
              {e.label}
            </div>
          )
        }
        const Icon = e.icon!
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            onClick={e.onClick}
            className={cn(
              'w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left transition-colors',
              'hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
            {e.label}
          </button>
        )
      })}
    </div>
  )
})
