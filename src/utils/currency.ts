// 币种规范化与换算。
//
// NodeGet 后端为每个节点存了一个自由格式的 `metadata_price_unit`(例如 "$"、"¥"、
// "CNY"、"元"、"€"、"EUR"),不同节点可能用不同币种。费用统计页绝不能假设所有价格
// 都是 USD —— 必须先按每个节点自己的单位归一化、换算到 USD 基准,再统一渲染成用户
// 选定的展示币种。
//
// 歧义按典型 NodeGet(中文)用户习惯解决:
//   "¥"/"￥" -> CNY(而非 JPY),"$" -> USD(而非 HKD/AUD/...)。

export interface Currency {
  /** 规范化的 ISO-ish 代码,作为内部唯一键 */
  code: string
  /** 中文名 */
  name: string
  /** 展示符号 */
  symbol: string
  /** 每 1 USD 等于多少该币种(USD 自身为 1)。静态估算,2026 年量级 */
  rate: number
}

// 展示币种按钮列表（最常用 14 种）
export const CURRENCIES: Currency[] = [
  { code: 'USD', name: '美元', symbol: '$', rate: 1 },
  { code: 'CNY', name: '人民币', symbol: '¥', rate: 7.25 },
  { code: 'EUR', name: '欧元', symbol: '€', rate: 0.92 },
  { code: 'GBP', name: '英镑', symbol: '£', rate: 0.79 },
  { code: 'JPY', name: '日元', symbol: '¥', rate: 155 },
  { code: 'HKD', name: '港币', symbol: 'HK$', rate: 7.8 },
  { code: 'TWD', name: '新台币', symbol: 'NT$', rate: 32 },
  { code: 'KRW', name: '韩元', symbol: '₩', rate: 1350 },
  { code: 'SGD', name: '新加坡元', symbol: 'S$', rate: 1.34 },
  { code: 'CAD', name: '加元', symbol: 'C$', rate: 1.36 },
  { code: 'AUD', name: '澳元', symbol: 'A$', rate: 1.52 },
  { code: 'RUB', name: '卢布', symbol: '₽', rate: 90 },
  { code: 'INR', name: '卢比', symbol: '₹', rate: 83 },
  { code: 'BRL', name: '雷亚尔', symbol: 'R$', rate: 5.0 },
]

// 额外可识别的常见小众 VPS 币种（防止被静默当成 USD 放大几十倍）
const EXTRA_CURRENCIES: Currency[] = [
  { code: 'CHF', name: '瑞士法郎', symbol: 'CHF ', rate: 0.88 },
  { code: 'TRY', name: '土耳其里拉', symbol: '₺', rate: 36 },
  { code: 'PLN', name: '波兰兹罗提', symbol: 'zł', rate: 4.0 },
  { code: 'MYR', name: '马来西亚林吉特', symbol: 'RM', rate: 4.45 },
  { code: 'THB', name: '泰铢', symbol: '฿', rate: 34.5 },
  { code: 'VND', name: '越南盾', symbol: '₫', rate: 25400 },
  { code: 'NZD', name: '新西兰元', symbol: 'NZ$', rate: 1.72 },
  { code: 'PHP', name: '菲律宾比索', symbol: '₱', rate: 58 },
  { code: 'IDR', name: '印尼盾', symbol: 'Rp', rate: 16200 },
  { code: 'UAH', name: '乌克兰格里夫纳', symbol: '₴', rate: 41.5 },
]

const BY_CODE = new Map([...CURRENCIES, ...EXTRA_CURRENCIES].map(c => [c.code, c]))

// 自由格式单位 -> 规范化代码 的别名表。键全部小写比较。
const ALIASES: Record<string, string> = {
  // USD
  $: 'USD', us$: 'USD', usd: 'USD', dollar: 'USD', '美元': 'USD', '刀': 'USD', '美刀': 'USD',
  // CNY(¥ 默认归 CNY)
  '¥': 'CNY', '￥': 'CNY', cny: 'CNY', rmb: 'CNY', '人民币': 'CNY', '元': 'CNY', '块': 'CNY', '块钱': 'CNY',
  // JPY(需显式写 JPY/JP¥/日元/円 才归日元)
  'jp¥': 'JPY', 'jp￥': 'JPY', jpy: 'JPY', '日元': 'JPY', '円': 'JPY', yen: 'JPY', '日圆': 'JPY',
  // EUR
  '€': 'EUR', eur: 'EUR', '欧元': 'EUR', euro: 'EUR', '欧': 'EUR',
  // GBP
  '£': 'GBP', gbp: 'GBP', '英镑': 'GBP', pound: 'GBP', '镑': 'GBP',
  // HKD
  hk$: 'HKD', hkd: 'HKD', '港币': 'HKD', '港元': 'HKD', '港': 'HKD',
  // TWD
  nt$: 'TWD', twd: 'TWD', '新台币': 'TWD', '台币': 'TWD',
  // KRW
  '₩': 'KRW', krw: 'KRW', '韩元': 'KRW', won: 'KRW', '韩币': 'KRW',
  // SGD
  s$: 'SGD', sg$: 'SGD', sgd: 'SGD', '新加坡元': 'SGD', '坡币': 'SGD', '新币': 'SGD',
  // CAD
  c$: 'CAD', ca$: 'CAD', cad: 'CAD', '加元': 'CAD', '加币': 'CAD',
  // AUD
  a$: 'AUD', au$: 'AUD', aus$: 'AUD', aud: 'AUD', '澳元': 'AUD', '澳币': 'AUD',
  // RUB
  '₽': 'RUB', rub: 'RUB', '卢布': 'RUB', '俄罗斯卢布': 'RUB',
  // INR
  '₹': 'INR', inr: 'INR', '卢比': 'INR', '印度卢比': 'INR',
  // BRL
  r$: 'BRL', brl: 'BRL', '雷亚尔': 'BRL',
  // Extra
  chf: 'CHF', '瑞郎': 'CHF', '瑞士法郎': 'CHF',
  '₺': 'TRY', try: 'TRY', '里拉': 'TRY', '土耳其里拉': 'TRY',
  'zł': 'PLN', pln: 'PLN', '兹罗提': 'PLN',
  rm: 'MYR', myr: 'MYR', '马币': 'MYR', '林吉特': 'MYR',
  '฿': 'THB', thb: 'THB', '泰铢': 'THB',
  '₫': 'VND', vnd: 'VND', '越南盾': 'VND',
  nz$: 'NZD', nzd: 'NZD', '纽币': 'NZD', '新西兰元': 'NZD',
  '₱': 'PHP', php: 'PHP', '比索': 'PHP',
  rp: 'IDR', idr: 'IDR', '印尼盾': 'IDR',
  '₴': 'UAH', uah: 'UAH', '格里夫纳': 'UAH',
}

// 多字符别名按长度降序预排序,避免 "$"/"元"/"¥" 先吞掉 "HK$"/"NT$"/"JP¥"/"AUS$"/"日元"/"美元" 等
const MULTI_ALIASES = Object.entries(ALIASES)
  .filter(([k]) => k.length > 1)
  .sort((a, b) => b[0].length - a[0].length)

export function normalizeCurrency(unit: string | undefined | null): string {
  if (unit == null) return 'USD'
  const raw = String(unit).trim()
  if (!raw) return 'USD'

  // 1) 精确代码匹配(大小写不敏感),如 "cny"/"CNY"
  const upper = raw.toUpperCase()
  if (BY_CODE.has(upper)) return upper

  // 2) 整串别名匹配
  const lower = raw.toLowerCase()
  if (ALIASES[lower]) return ALIASES[lower]
  if (ALIASES[raw]) return ALIASES[raw]

  // 3) 内嵌多字符别名/货币代码优先(最长优先)
  for (const [key, code] of MULTI_ALIASES) {
    if (lower.includes(key) || raw.includes(key)) return code
  }
  for (const ch of raw) {
    if (ALIASES[ch]) return ALIASES[ch]
  }

  return 'USD'
}

export function getCurrency(code: string): Currency {
  return BY_CODE.get(code) ?? CURRENCIES[0]
}

// ============ 实时汇率 ============
// 免 key 的 open.er-api(返回 "每 1 USD 兑换多少目标币"),localStorage 缓存 24h,
// 失败则回退到上面的静态 rate。

const FX_CACHE_KEY = 'nodeget.fxrates'
const FX_TTL = 24 * 3600 * 1000
const FX_TIMEOUT_MS = 8000
const FX_ENDPOINT = 'https://open.er-api.com/v6/latest/USD'

let liveRates: Record<string, number> | null = null
let liveUpdatedAt: number | null = null
let fxFetchedAt = 0
let fxVersion = 0
let fxPromise: Promise<void> | null = null

/** 取某币种相对 USD 的汇率:优先实时,否则静态 */
function rateOf(code: string): number {
  const live = liveRates?.[code]
  if (typeof live === 'number' && Number.isFinite(live) && live > 0) return live
  return getCurrency(code).rate
}

export interface RatesMeta {
  source: 'live' | 'static'
  updatedAt: number | null
  version: number
}

export function ratesMeta(): RatesMeta {
  return { source: liveRates ? 'live' : 'static', updatedAt: liveUpdatedAt, version: fxVersion }
}

/** 加载实时汇率(命中缓存或拉取一次);TTL 过期自动刷新,失败允许后续重试 */
export function ensureLiveRates(): Promise<void> {
  if (fxPromise && (!fxFetchedAt || Date.now() - fxFetchedAt < FX_TTL)) return fxPromise
  const req = (async () => {
    // 1) 读缓存
    try {
      const raw = localStorage.getItem(FX_CACHE_KEY)
      if (raw) {
        const cached = JSON.parse(raw) as { ts: number; updatedAt?: number; rates: Record<string, number> }
        if (cached?.rates && Date.now() - cached.ts < FX_TTL) {
          liveRates = cached.rates
          liveUpdatedAt = cached.updatedAt ?? cached.ts
          fxFetchedAt = cached.ts
          fxVersion++
          return
        }
      }
    } catch { /* ignore */ }
    // 2) 拉取(带超时,避免挂死永久卡住 fxPromise)
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = ctrl ? setTimeout(() => ctrl.abort(), FX_TIMEOUT_MS) : null
    try {
      const res = await fetch(FX_ENDPOINT, ctrl ? { signal: ctrl.signal } : undefined)
      if (!res.ok) throw new Error(`fx ${res.status}`)
      const j = await res.json()
      if (j?.result === 'success' && j.rates) {
        liveRates = j.rates as Record<string, number>
        liveUpdatedAt = j.time_last_update_unix ? j.time_last_update_unix * 1000 : Date.now()
        fxFetchedAt = Date.now()
        fxVersion++
        try {
          localStorage.setItem(
            FX_CACHE_KEY,
            JSON.stringify({ ts: fxFetchedAt, updatedAt: liveUpdatedAt, rates: j.rates }),
          )
        } catch { /* ignore */ }
      } else {
        if (fxPromise === req) fxPromise = null
      }
    } catch {
      if (fxPromise === req) fxPromise = null
    } finally {
      if (timer != null) clearTimeout(timer)
    }
  })()
  fxPromise = req
  return req
}

export function toUSD(amount: number, fromUnit: string | undefined | null): number {
  const rate = rateOf(normalizeCurrency(fromUnit))
  if (!Number.isFinite(amount) || !Number.isFinite(rate) || rate <= 0) return 0
  return amount / rate
}

export function fromUSD(usd: number, toCode: string): number {
  const rate = rateOf(toCode)
  if (!Number.isFinite(usd) || !Number.isFinite(rate)) return 0
  return usd * rate
}

export function convert(amount: number, fromUnit: string | undefined | null, toCode: string): number {
  return fromUSD(toUSD(amount, fromUnit), toCode)
}

export function formatMoney(amount: number, code: string, fractionDigits = 2): string {
  const c = getCurrency(code)
  const n = Number.isFinite(amount) ? amount : 0
  const fixed = n.toLocaleString('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
  return `${c.symbol}${fixed}`
}
