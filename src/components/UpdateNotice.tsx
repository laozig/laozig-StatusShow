import { memo, useState } from 'react'
import { Sparkles, X, RefreshCw, GitCommitHorizontal } from 'lucide-react'
import { useLatestVersion } from '../hooks/useLatestVersion'
import { parseGitRepo } from '../utils/git'

const DISMISS_KEY = 'nodeget.dismissedVersion'
const trimSlash = (s: string) => s.replace(/\/+$/, '')
const stripV = (s: string) => s.replace(/^v/i, '')

/** 左下角浮动更新提示:发现比当前构建更新的版本时出现,可关闭(同版本不再打扰)。 */
export const UpdateNotice = memo(function UpdateNotice({ repo, distPage }: { repo?: string; distPage?: string }) {
  const { current, latest, outdated } = useLatestVersion(repo, distPage)
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY)
    } catch {
      return null
    }
  })

  if (!outdated || !latest || dismissed === latest) return null

  const cleanCurrent = stripV(current)
  const cleanLatest = stripV(latest)
  const git = repo ? parseGitRepo(repo) : null
  const cleanRepo = repo ? trimSlash(repo).replace(/\.git$/, '') : undefined
  const changelogUrl = git
    ? git.host === 'gitlab.com'
      ? `https://gitlab.com/${git.user}/${git.repo}/-/commits/main`
      : `https://github.com/${git.user}/${git.repo}/commits/main`
    : cleanRepo
  // 主操作:跳到 NodeGet 主控重新拉取本主题的最新版(一键更新);无 dist_page 时回退到 zip / releases
  const dashUrl = distPage
    ? `https://dash.nodeget.com/#/dashboard/theme-management?add=${encodeURIComponent(trimSlash(distPage))}`
    : null
  const zipUrl = distPage
    ? `${trimSlash(distPage)}/NodeGet-StatusShow.zip?version=v${encodeURIComponent(cleanLatest)}`
    : cleanRepo
      ? `${cleanRepo}/releases`
      : null
  const updateUrl = dashUrl || zipUrl
  const updateLabel = dashUrl ? '一键更新' : '下载新版'

  const close = () => {
    try { localStorage.setItem(DISMISS_KEY, latest) } catch { /* ignore */ }
    setDismissed(latest)
  }

  return (
    <div
      className="fixed bottom-5 left-4 right-16 sm:left-5 sm:right-auto sm:w-72 z-40 rounded-2xl border border-border/60 bg-popover/95 text-popover-foreground backdrop-blur-xl p-4 shadow-xl animate-slide-up"
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <button
        type="button"
        onClick={close}
        aria-label="忽略此版本"
        title="忽略此版本"
        className="absolute top-2 right-2 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className="flex items-center gap-2 text-primary font-semibold text-sm pr-6">
        <Sparkles className="h-4 w-4 shrink-0" />
        发现新版本
      </div>

      <p className="mt-1.5 text-xs text-muted-foreground">
        当前 <span className="font-mono">v{cleanCurrent}</span>
        <span className="mx-1">→</span>
        最新 <span className="font-mono text-foreground font-medium">v{cleanLatest}</span>
      </p>

      <div className="mt-3 flex gap-2">
        {changelogUrl && (
          <a
            href={changelogUrl}
            target="_blank"
            rel="noreferrer"
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs hover:border-primary/50 hover:text-primary transition-colors"
          >
            <GitCommitHorizontal className="h-3.5 w-3.5" />
            更新内容
          </a>
        )}
        {updateUrl && (
          <a
            href={updateUrl}
            target="_blank"
            rel="noreferrer"
            className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {updateLabel}
          </a>
        )}
      </div>
    </div>
  )
})
