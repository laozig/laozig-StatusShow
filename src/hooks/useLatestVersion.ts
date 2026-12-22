import { useEffect, useState } from 'react'
import { parseGitRepo } from '../utils/git'

// 语义化版本比较:latest 是否严格新于 current(避免本地领先时误报)
function isNewer(latest: string, current: string): boolean {
  const parse = (s: string) => s.replace(/^v/i, '').split(/[-+]/)[0].split('.').map(n => Number(n) || 0)
  const a = parse(latest)
  const b = parse(current)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0
    const y = b[i] || 0
    if (x !== y) return x > y
  }
  return false
}

const trimSlash = (s: string) => s.replace(/\/+$/, '')

async function pickVersion(url: string, field: 'version'): Promise<string | null> {
  try {
    const r = await fetch(url, { cache: 'no-cache' })
    if (!r.ok) return null
    const j = await r.json()
    return j?.[field] ? String(j[field]) : null
  } catch {
    return null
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
