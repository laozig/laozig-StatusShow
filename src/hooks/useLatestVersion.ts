import { useEffect, useState } from 'react'
import { parseGitRepo } from '../utils/git'

const FETCH_TIMEOUT_MS = 6_000

function parseSemver(raw: string) {
  const cleaned = raw.trim().replace(/^v/i, '').split('+')[0]
  const dashIdx = cleaned.indexOf('-')
  const coreStr = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned
  const preStr = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : ''
  const core = coreStr.split('.').map(n => Number(n) || 0)
  const pre = preStr ? preStr.split('.') : []
  return { core, pre }
}

// SemVer 2.0 比较:latest 是否严格新于 current(正确处理 prerelease，如 1.8.0 > 1.8.0-beta.1)
function isNewer(latest: string, current: string): boolean {
  const a = parseSemver(latest)
  const b = parseSemver(current)
  const len = Math.max(a.core.length, b.core.length)
  for (let i = 0; i < len; i++) {
    const x = a.core[i] || 0
    const y = b.core[i] || 0
    if (x !== y) return x > y
  }
  if (!a.pre.length && b.pre.length) return true
  if (a.pre.length && !b.pre.length) return false
  if (!a.pre.length && !b.pre.length) return false

  const pLen = Math.max(a.pre.length, b.pre.length)
  for (let i = 0; i < pLen; i++) {
    const x = a.pre[i]
    const y = b.pre[i]
    if (x === undefined) return false
    if (y === undefined) return true
    if (x === y) continue
    const xn = /^\d+$/.test(x) ? Number(x) : null
    const yn = /^\d+$/.test(y) ? Number(y) : null
    if (xn != null && yn != null) return xn > yn
    if (xn != null) return false
    if (yn != null) return true
    return x > y
  }
  return false
}

const trimSlash = (s: string) => s.replace(/\/+$/, '')

async function pickVersion(url: string, field: 'version'): Promise<string | null> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS)
  try {
    const r = await fetch(url, { cache: 'no-cache', signal: ac.signal })
    if (!r.ok) return null
    const j = await r.json()
    return j?.[field] ? String(j[field]) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchLatest(repo?: string, distPage?: string): Promise<string | null> {
  // 1. 优先自己的部署站(CF Pages CDN,国内基本可达;需 _headers 放行 CORS)
  if (distPage) {
    const v = await pickVersion(`${trimSlash(distPage)}/nodeget-theme.json`, 'version')
    if (v) return v
  }
  // 2. 回退 GitHub/GitLab 上 main 分支的 package.json
  const git = repo ? parseGitRepo(repo) : null
  if (git) {
    const rawUrl = git.host === 'gitlab.com'
      ? `https://gitlab.com/${git.user}/${git.repo}/-/raw/main/package.json`
      : `https://raw.githubusercontent.com/${git.user}/${git.repo}/main/package.json`
    const v = await pickVersion(rawUrl, 'version')
    if (v) return v
  }
  return null
}

// 进程级缓存(按 repo + distPage 隔离):Footer 与 UpdateNotice 共用,只请求一次
const cache = new Map<string, Promise<string | null>>()

/** 检测是否有比当前构建更新的版本。current 来自构建时注入的 __APP_VERSION__。 */
export function useLatestVersion(repo?: string, distPage?: string) {
  const [latest, setLatest] = useState<string | null>(null)

  useEffect(() => {
    if (!repo && !distPage) {
      setLatest(null)
      return
    }
    let alive = true
    const key = `${repo ?? ''}|${distPage ?? ''}`
    let pending = cache.get(key)
    if (!pending) {
      pending = fetchLatest(repo, distPage).then(v => {
        if (v == null) cache.delete(key)
        return v
      })
      cache.set(key, pending)
    }
    pending.then(v => { if (alive) setLatest(v) })
    return () => { alive = false }
  }, [repo, distPage])

  const current = __APP_VERSION__
  const outdated = latest != null && isNewer(latest, current)
  return { current, latest, outdated }
}
