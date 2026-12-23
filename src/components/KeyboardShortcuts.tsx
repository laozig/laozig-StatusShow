import { useEffect, useRef, useState } from 'react'
import { Keyboard } from 'lucide-react'
import type { View } from '../types'

interface Props {
  onSearch: () => void
  onCycleTheme: () => void
  onView: (v: View) => void
  onThemePanel: () => void
  onBilling: () => void
  modalOpen?: boolean
}

const IS_APPLE =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

/**
 * 全局键盘快捷键。在输入框内或弹层打开时不触发。
 *   /  或 ⌘/Ctrl+K → 聚焦搜索
 *   1 / 2 / 3       → 卡片 / 表格 / 地图
 *   t               → 主题外观面板
 *   b               → 费用统计
 *   Shift+D         → 切换明暗
 */
export function useKeyboardShortcuts({ onSearch, onCycleTheme, onView, onThemePanel, onBilling, modalOpen = false }: Props) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || modalOpen) return
      const t = e.target
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable)
      ) return

      const lower = e.key.toLowerCase()

      // 搜索
      if (((e.ctrlKey || e.metaKey) && lower === 'k') || (e.key === '/' && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault()
        onSearch()
        return
      }
      if (e.ctrlKey || e.metaKey) return

      if (lower === 'd' && e.shiftKey) {
        onCycleTheme()
        return
      }

      switch (lower) {
        case '1': onView('cards'); break
        case '2': onView('table'); break
        case '3': onView('map'); break
        case 't': onThemePanel(); break
        case 'b': onBilling(); break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onSearch, onCycleTheme, onView, onThemePanel, onBilling, modalOpen])
}

const SHORTCUTS = [
  { keys: [IS_APPLE ? '⌘K' : 'Ctrl+K', '/'], desc: '聚焦搜索框' },
  { keys: ['1', '2', '3'], desc: '切换 卡片 / 表格 / 地图' },
  { keys: ['T'], desc: '打开主题外观' },
  { keys: ['B'], desc: '打开费用统计' },
  { keys: ['Shift+D'], desc: '切换明暗模式' },
  { keys: ['Esc'], desc: '关闭当前弹窗' },
]

export function KeyboardHint() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as HTMLElement)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative hidden xl:block shrink-0">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-label="查看键盘快捷键"
        title="查看键盘快捷键"
        className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted/60 font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <kbd className="px-1.5 py-0.5 rounded border bg-muted text-[10px]">{IS_APPLE ? '⌘K' : 'Ctrl+K'}</kbd>
        <Keyboard className="h-3.5 w-3.5 opacity-70" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="键盘快捷键"
          className="absolute right-0 top-full mt-2 z-30 w-60 rounded-xl border border-border/60 bg-popover/95 backdrop-blur-xl p-3 shadow-xl animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="text-[11px] font-semibold text-foreground mb-2">键盘快捷键</div>
          <div className="space-y-1.5 text-[11px]">
            {SHORTCUTS.map(s => (
              <div key={s.desc} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{s.desc}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {s.keys.map(k => (
                    <kbd key={k} className="px-1.5 py-0.5 rounded border bg-muted font-mono text-[10px] text-foreground">
                      {k}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
