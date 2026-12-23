import { memo, useEffect, useState } from 'react'
import { Globe, MapPin, Wifi, Shield, RefreshCw, Eye, EyeOff, Copy, Check } from 'lucide-react'
import { useToast } from './Toast'

const CACHE_KEY = 'nodeget.ipinfo.v1'
const CACHE_TTL_MS = 15 * 60 * 1000
const FETCH_TIMEOUT_MS = 8_000

interface IpInfo {
  ip: string
  city?: string
  region?: string
  org?: string
  company?: string
  timezone?: string
}

function readCachedIp(): IpInfo | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts?: number; data?: IpInfo }
    if (
      parsed?.data?.ip &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < CACHE_TTL_MS
    ) {
      return parsed.data
    }
  } catch {
    // ignore storage errors
  }
  return null
}

function writeCachedIp(data: IpInfo) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }))
  } catch {
    // ignore storage errors
  }
}

export const IpCard = memo(function IpCard() {
  const [data, setData] = useState<IpInfo | null>(() => readCachedIp())
  const [loading, setLoading] = useState(() => !readCachedIp())
  const [error, setError] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)
  const { addToast } = useToast()

  useEffect(() => {
    if (data) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
    fetch('https://ipinfo.io/json', { signal: ctrl.signal })
      .then(r => {
        if (!r.ok) throw new Error(`ipinfo ${r.status}`)
        return r.json()
      })
      .then((d: IpInfo) => {
        if (d?.ip) {
          setData(d)
          writeCachedIp(d)
        } else {
          setError(true)
        }
        setLoading(false)
      })
      .catch(err => {
        if (ctrl.signal.aborted && err?.name === 'AbortError') {
          // 可能是组件卸载或超时：仅在卸载外设置错误状态
          setError(true)
          setLoading(false)
          return
        }
        setError(true)
        setLoading(false)
      })
      .finally(() => clearTimeout(timer))

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [data])

  if (error) return null

  const ip: string = data?.ip || ''
  const maskedIp = ip.replace(/[0-9a-fA-F]/g, '•')
  const regionText = [data?.city, data?.region].filter(Boolean).join(' ') || '--'

  const copyIp = async () => {
    if (!ip) return
    try {
      await navigator.clipboard.writeText(ip)
      setCopied(true)
      addToast({ type: 'info', title: '已复制当前 IP', message: revealed ? ip : maskedIp })
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      addToast({ type: 'warning', title: '复制失败' })
    }
  }

  return (
    <div className="card-glass rounded-xl px-4 py-3 animate-slide-up relative panel-arch">
      <div className="flex items-center gap-2 mb-2">
        <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          访客信息
        </span>
        {loading && <RefreshCw className="h-3 w-3 animate-spin text-muted-foreground ml-auto" />}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs animate-pulse" aria-hidden>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-1.5 py-0.5">
              <div className="h-2.5 w-10 rounded bg-muted/60" />
              <div className="h-3.5 w-24 rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {/* IP:支持遮掩(默认隐藏,点眼睛查看,支持一键复制)*/}
          <div className="flex items-center gap-2 min-w-0">
            <Wifi className="h-3 w-3 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] text-muted-foreground">IP</div>
              <div className="flex items-center gap-1 min-w-0">
                <span className={cnIp(revealed)} title={revealed ? ip : '已隐藏'}>
                  {revealed ? ip : (maskedIp || '••••••')}
                </span>
                <button
                  type="button"
                  onClick={() => setRevealed(v => !v)}
                  aria-label={revealed ? '隐藏 IP' : '显示 IP'}
                  title={revealed ? '隐藏 IP' : '显示 IP'}
                  className="shrink-0 p-1 -m-0.5 rounded text-muted-foreground/75 hover:text-foreground hover:bg-muted/50 transition-colors"
                >
                  {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={copyIp}
                  aria-label="复制 IP"
                  title="复制 IP"
                  className="shrink-0 p-1 -m-0.5 rounded text-muted-foreground/75 hover:text-foreground hover:bg-muted/50 transition-colors"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </div>
          <InfoItem icon={<MapPin className="h-3 w-3 text-rose-600 dark:text-rose-400 shrink-0" />} label="地区" value={regionText} />
          <InfoItem icon={<Globe className="h-3 w-3 text-violet-600 dark:text-violet-400 shrink-0" />} label="组织" value={data.org || data.company || '--'} />
          <InfoItem icon={<Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />} label="时区" value={data.timezone || '--'} />
        </div>
      ) : null}
    </div>
  )
})

function cnIp(revealed: boolean): string {
  return revealed
    ? 'font-mono font-medium text-foreground/80 truncate'
    : 'font-mono font-medium text-foreground/80 truncate tracking-[0.15em] select-none'
}

function InfoItem({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="text-[10px] text-muted-foreground">{label}</div>
        <div className="font-mono font-medium text-foreground/80 truncate" title={value}>{value}</div>
      </div>
    </div>
  )
}
