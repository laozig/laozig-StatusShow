// 外观状态中枢。
//
// 统一管理 明暗模式 / 强调色 / 卡片风格 / 预设主题 四个维度,采用模块级 store +
// useSyncExternalStore,使 Navbar 的明暗按钮、主题面板、卡片渲染等多处共享同一状态。
//
// 取值优先级:用户在页内显式选择(localStorage 覆盖) > NodeGet 面板配置默认 > 内置默认。
// 应用方式:
//   - mode   -> <html> 上 .dark / .light class(按预设固定底色做有效亮度校准)
//   - accent -> <html data-accent="...">  驱动 --primary/--accent/--ring
//   - preset -> <html data-theme="...">   驱动背景/圆角/底色等"整体气质"
// 选预设主题时,会连带把该主题的标志强调色一并应用(用户之后仍可单独改强调色)。

import { useSyncExternalStore } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedMode = 'light' | 'dark'

export interface Appearance {
  mode: ThemeMode
  /** 实际生效的页面明暗类(考虑 system 及固定底色预设) */
  resolvedMode: ResolvedMode
  /** 当前预设是否锁定表面明暗('dark' | 'light' | null) */
  fixedSurface: ResolvedMode | null
  accent: string
  card: string
  preset: string
  ticker: boolean
}

export interface AccentDef { code: string; name: string; hex: string; lightFg?: boolean }
export interface PresetDef {
  code: string
  name: string
  accent: string
  desc: string
  swatch: [string, string]
  surface?: ResolvedMode
}
export interface CardDef { code: string; name: string; desc: string }

// 17 种强调色(对应 global.css 的 [data-accent="..."])
export const ACCENTS: AccentDef[] = [
  { code: 'cyan', name: '青', hex: '#06b6d4', lightFg: true },
  { code: 'sky', name: '天蓝', hex: '#0ea5e9', lightFg: true },
  { code: 'blue', name: '蓝', hex: '#3b82f6' },
  { code: 'indigo', name: '靛蓝', hex: '#6366f1' },
  { code: 'violet', name: '紫罗兰', hex: '#8b5cf6' },
  { code: 'purple', name: '紫', hex: '#a855f7' },
  { code: 'fuchsia', name: '品红', hex: '#d946ef' },
  { code: 'pink', name: '粉', hex: '#ec4899' },
  { code: 'rose', name: '玫红', hex: '#f43f5e' },
  { code: 'red', name: '红', hex: '#ef4444' },
  { code: 'orange', name: '橙', hex: '#f97316', lightFg: true },
  { code: 'amber', name: '琥珀', hex: '#f59e0b', lightFg: true },
  { code: 'lime', name: '黄绿', hex: '#84cc16', lightFg: true },
  { code: 'green', name: '绿', hex: '#22c55e', lightFg: true },
  { code: 'emerald', name: '翠绿', hex: '#10b981', lightFg: true },
  { code: 'teal', name: '青绿', hex: '#14b8a6', lightFg: true },
  { code: 'slate', name: '石墨', hex: '#64748b' },
]

// 命名预设主题(对应 global.css 的 [data-theme="..."])。
// 每套不仅换色,还换字体 / 圆角 / 调色板 / 质感,风格迥异。
export const PRESETS: PresetDef[] = [
  { code: 'nebula', name: '星云', accent: 'cyan', desc: '青紫玻璃 · 柔和渐变', swatch: ['#22d3ee', '#a855f7'] },
  { code: 'modern', name: '简洁现代', accent: 'blue', desc: '留白 · 简约 · 无衬线', swatch: ['#3b82f6', '#6366f1'] },
  { code: 'tech', name: '科技', accent: 'cyan', desc: '等宽终端 · 网格底纹', swatch: ['#06b6d4', '#22d3ee'], surface: 'dark' },
  { code: 'future', name: '未来', accent: 'violet', desc: 'Orbitron · 霓虹辉光', swatch: ['#8b5cf6', '#d946ef'], surface: 'dark' },
  { code: 'pixel', name: '像素', accent: 'green', desc: '点阵字 · 硬投影 · 方块风', swatch: ['#84cc16', '#22c55e'], surface: 'light' },
  { code: 'realistic', name: '写实', accent: 'slate', desc: '中性实色 · 分层柔影', swatch: ['#64748b', '#475569'] },
  { code: 'antique', name: '古朴', accent: 'teal', desc: '草书 · 青绿山水', swatch: ['#3f9c80', '#1e3a32'] },
  { code: 'medieval', name: '中世纪', accent: 'amber', desc: 'Cinzel 刻铭 · 暗石烫金', swatch: ['#c9a227', '#7a2828'], surface: 'dark' },
  { code: 'wartorn', name: '战损', accent: 'amber', desc: '打字机 · 做旧裂边', swatch: ['#8a6a32', '#5a4a3a'], surface: 'dark' },
]

export const CARD_STYLES: CardDef[] = [
  { code: 'glass', name: '玻璃', desc: '玻璃拟态 · 模糊发光' },
  { code: 'classic', name: '经典', desc: '实色卡片 · 清晰边框' },
  { code: 'minimal', name: '极简', desc: '透明描边 · 轻量' },
]

// 按需加载各预设所需 Google Fonts（nebula/modern/realistic 使用系统字体，零外部字体阻塞）
const ANTIQUE_POEM_TEXT = encodeURIComponent('山高水长物象千万非有老笔清壮可穷十八日上阳台书太白')
const PRESET_FONT_URLS: Record<string, string[]> = {
  tech: ['https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap'],
  future: ['https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700&display=swap'],
  pixel: ['https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap'],
  antique: [
    'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=ZCOOL+XiaoWei&display=swap',
    `https://fonts.googleapis.com/css2?family=Liu+Jian+Mao+Cao&text=${ANTIQUE_POEM_TEXT}&display=swap`,
  ],
  medieval: ['https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=MedievalSharp&family=Pirata+One&display=swap'],
  wartorn: ['https://fonts.googleapis.com/css2?family=Special+Elite&display=swap'],
}
const loadedFontPresets = new Set<string>()

function ensurePresetFonts(preset: string) {
  if (typeof document === 'undefined' || loadedFontPresets.has(preset)) return
  const urls = PRESET_FONT_URLS[preset]
  if (!urls?.length) return
  loadedFontPresets.add(preset)
  for (const href of urls) {
    if (document.querySelector(`link[data-preset-font="${href}"]`)) continue
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    link.dataset.presetFont = href
    document.head.appendChild(link)
  }
}

const THEME_META_COLOR: Record<string, { dark: string; light: string }> = {
  nebula: { dark: '#0a0d14', light: '#f4f6fa' },
  modern: { dark: '#0d0d0d', light: '#f5f5f5' },
  tech: { dark: '#050f14', light: '#050f14' },
  future: { dark: '#0b0814', light: '#0b0814' },
  pixel: { dark: '#63a8f8', light: '#63a8f8' },
  realistic: { dark: '#13171c', light: '#dce0e6' },
  antique: { dark: '#0d1617', light: '#dce6e3' },
  medieval: { dark: '#10141a', light: '#10141a' },
  wartorn: { dark: '#151310', light: '#151310' },
}

const LS = {
  mode: 'nodeget.theme',
  accent: 'nodeget.accent',
  card: 'nodeget.card',
  preset: 'nodeget.preset',
  ticker: 'nodeget.ticker',
}

const VALID_MODES = new Set<ThemeMode>(['light', 'dark', 'system'])
const VALID_ACCENTS = new Set(ACCENTS.map(a => a.code))
const VALID_CARDS = new Set(CARD_STYLES.map(c => c.code))
const PRESET_MAP = new Map(PRESETS.map(p => [p.code, p]))

type StoredAppearance = Pick<Appearance, 'mode' | 'accent' | 'card' | 'preset' | 'ticker'>

const BAKED: StoredAppearance = {
  mode: 'dark',
  accent: 'cyan',
  card: 'glass',
  preset: 'antique',
  ticker: true,
}

let configDefaults: Partial<StoredAppearance> = {}
let overrides: Partial<StoredAppearance> = readOverrides()

function readOverrides(): Partial<StoredAppearance> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const o: Partial<StoredAppearance> = {}
    const m = localStorage.getItem(LS.mode)
    if (m && VALID_MODES.has(m as ThemeMode)) o.mode = m as ThemeMode
    const a = localStorage.getItem(LS.accent)
    if (a && VALID_ACCENTS.has(a)) o.accent = a
    const c = localStorage.getItem(LS.card)
    if (c && VALID_CARDS.has(c)) o.card = c
    const p = localStorage.getItem(LS.preset)
    if (p && PRESET_MAP.has(p)) o.preset = p
    const tk = localStorage.getItem(LS.ticker)
    if (tk === 'true' || tk === 'false') o.ticker = tk === 'true'
    return o
  } catch {
    return {}
  }
}

export function resolveMode(mode: ThemeMode): ResolvedMode {
  if (mode === 'system') {
    return typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  }
  return mode
}

export function presetSurface(preset: string): ResolvedMode | null {
  return PRESET_MAP.get(preset)?.surface ?? null
}

function compute(): Appearance {
  const mode = overrides.mode ?? configDefaults.mode ?? BAKED.mode
  const preset = overrides.preset ?? configDefaults.preset ?? BAKED.preset
  const fixedSurface = presetSurface(preset)
  const resolvedMode = fixedSurface ?? resolveMode(mode)
  return {
    mode,
    resolvedMode,
    fixedSurface,
    accent: overrides.accent ?? configDefaults.accent ?? BAKED.accent,
    card: overrides.card ?? configDefaults.card ?? BAKED.card,
    preset,
    ticker: overrides.ticker ?? configDefaults.ticker ?? BAKED.ticker,
  }
}

let snapshot = compute()
const listeners = new Set<() => void>()

function applyDOM(a: Appearance) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', a.resolvedMode === 'dark')
  root.classList.toggle('light', a.resolvedMode === 'light')
  root.setAttribute('data-accent', a.accent)
  if (a.preset && a.preset !== 'nebula') root.setAttribute('data-theme', a.preset)
  else root.removeAttribute('data-theme')

  ensurePresetFonts(a.preset)

  const palette = THEME_META_COLOR[a.preset] ?? THEME_META_COLOR.nebula
  const metaColor = palette[a.resolvedMode]
  const metaEl = document.querySelector('meta[name="theme-color"]')
  if (metaEl && metaEl.getAttribute('content') !== metaColor) {
    metaEl.setAttribute('content', metaColor)
  }
}

function update() {
  snapshot = compute()
  applyDOM(snapshot)
  for (const l of listeners) l()
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

// 跟随系统:监听系统明暗变化
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if ((overrides.mode ?? configDefaults.mode ?? BAKED.mode) === 'system') update()
  }
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange)
  else mq.addListener?.(onChange)
}

export function setMode(mode: ThemeMode) {
  overrides.mode = mode
  try { localStorage.setItem(LS.mode, mode) } catch { /* ignore */ }
  update()
}

export function cycleMode() {
  const order: ThemeMode[] = ['dark', 'light', 'system']
  const cur = snapshot.mode
  setMode(order[(order.indexOf(cur) + 1) % order.length])
}

export function setAccent(accent: string) {
  if (!VALID_ACCENTS.has(accent)) return
  overrides.accent = accent
  try { localStorage.setItem(LS.accent, accent) } catch { /* ignore */ }
  update()
}

export function setCard(card: string) {
  if (!VALID_CARDS.has(card)) return
  overrides.card = card
  try { localStorage.setItem(LS.card, card) } catch { /* ignore */ }
  update()
}

export function setTicker(on: boolean) {
  overrides.ticker = on
  try { localStorage.setItem(LS.ticker, String(on)) } catch { /* ignore */ }
  update()
}

export function setPreset(code: string) {
  const p = PRESET_MAP.get(code)
  if (!p) return
  overrides.preset = code
  overrides.accent = p.accent
  try {
    localStorage.setItem(LS.preset, code)
    localStorage.setItem(LS.accent, p.accent)
  } catch { /* ignore */ }
  update()
}

export function resetAppearance() {
  overrides = {}
  try { for (const k of Object.values(LS)) localStorage.removeItem(k) } catch { /* ignore */ }
  update()
}

/** 由 config.json 的用户偏好注入默认值;不会覆盖用户在页内显式选择的项 */
export function setAppearanceDefaults(d: Partial<StoredAppearance>) {
  let changed = false
  if (d.mode && VALID_MODES.has(d.mode) && configDefaults.mode !== d.mode) {
    configDefaults.mode = d.mode
    changed = true
  }
  if (d.accent && VALID_ACCENTS.has(d.accent) && configDefaults.accent !== d.accent) {
    configDefaults.accent = d.accent
    changed = true
  }
  if (d.card && VALID_CARDS.has(d.card) && configDefaults.card !== d.card) {
    configDefaults.card = d.card
    changed = true
  }
  if (d.preset && PRESET_MAP.has(d.preset) && configDefaults.preset !== d.preset) {
    configDefaults.preset = d.preset
    changed = true
  }
  if (changed) update()
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot)
}

// 模块加载即应用一次,尽早消除明暗/主题闪烁
applyDOM(snapshot)
