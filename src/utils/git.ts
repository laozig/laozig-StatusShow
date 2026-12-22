export type RepoInfo = {
  host: 'github.com' | 'gitlab.com';
  user: string;
  repo: string;
};

/**
 * 从 GitHub 或 GitLab 仓库链接中解析出主机、用户名和项目名
 * @param url 仓库链接，支持 HTTPS 和 SSH
 * @returns { host, user, repo } 或 null（如果无法解析）
 */
export function parseGitRepo(url: string): RepoInfo | null {
  // 去掉首尾空白、末尾斜杠和 ".git"
  const clean = url.trim().replace(/\/+$/, "").replace(/\.git$/, "");

  // 正则匹配 HTTPS 链接，例如：
  // https://github.com/user/repo
  // https://gitlab.com/user/repo
  const httpsMatch = clean.match(/^https?:\/\/(?:www\.)?(github\.com|gitlab\.com)\/([^\/]+)\/([^\/]+)$/);
  if (httpsMatch) {
    return { host: httpsMatch[1] as RepoInfo['host'], user: httpsMatch[2], repo: httpsMatch[3] };
  }

  // 正则匹配 SSH 链接，例如：
  // git@github.com:user/repo.git
  // git@gitlab.com:user/repo.git
  const sshMatch = clean.match(/^git@(github\.com|gitlab\.com):([^\/]+)\/([^\/]+)$/);
  if (sshMatch) {
    return { host: sshMatch[1] as RepoInfo['host'], user: sshMatch[2], repo: sshMatch[3] };
  }

  // 匹配不到返回 null
  return null;
}