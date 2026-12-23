import { memo } from 'react'
import { ExternalLink, FolderSync } from 'lucide-react'
import { parseGitRepo } from '../utils/git'
import { useLatestVersion } from '../hooks/useLatestVersion'

const trimSlash = (s: string) => s.replace(/\/+$/, '')
const stripV = (s: string) => s.replace(/^v/i, '')

export const Footer = memo(function Footer({
  text,
  repo,
  dist_page,
}: {
  text?: string
  repo?: string
  dist_page?: string
}) {
  const { latest, outdated } = useLatestVersion(repo, dist_page)

  const git = repo ? parseGitRepo(repo) : null
  const cleanRepo = repo ? trimSlash(repo).replace(/\.git$/, '') : undefined
  const cleanLatest = latest ? stripV(latest) : null

  const latestDist =
    dist_page && cleanLatest
      ? `${trimSlash(dist_page)}/NodeGet-StatusShow.zip?version=v${encodeURIComponent(cleanLatest)}`
      : cleanRepo
        ? `${cleanRepo}/releases`
        : null

  return (
    <footer className="border-t border-border/50 backdrop-blur-sm bg-background/50">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-end gap-3 text-xs text-muted-foreground">
        <span className="mr-auto">
          {text || 'Powered by NodeGet'}
          {git && (
            <a
              href={cleanRepo || repo}
              target="_blank"
              rel="noreferrer"
              aria-label="查看源代码仓库"
              title="查看源代码仓库"
              className="ml-2 inline-flex items-center hover:text-primary transition-colors"
            >
              <ExternalLink className="inline-block w-3 h-3" />
            </a>
          )}
        </span>
        {outdated && cleanLatest && latestDist && (
          <a
            href={latestDist}
            target="_blank"
            rel="noreferrer"
            className="flex items-center hover:text-primary transition-colors ml-2 text-red-600 dark:text-red-400 font-medium"
          >
            <FolderSync className="inline-block w-3 h-3 mr-1" />
            升级到 v{cleanLatest}
          </a>
        )}
      </div>
    </footer>
  )
})
