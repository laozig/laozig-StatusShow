import { readdirSync, writeFileSync, statSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

const EXCLUDE_FILES = new Set([
  'nodeget-theme-files.json',
  'NodeGet-StatusShow.zip',
  'config.real.json',
])

function scanDirFiles(dir, root) {
  const files = []
  const base = root || dir

  for (const name of readdirSync(dir)) {
    const fullPath = resolve(dir, name)
    const stat = statSync(fullPath)
    if (stat.isFile()) {
      const rel = relative(base, fullPath).replace(/\\/g, '/')
      if (!EXCLUDE_FILES.has(rel)) files.push(rel)
    } else if (stat.isDirectory()) {
      files.push(...scanDirFiles(fullPath, base))
    }
  }

  return files
}

const distPath = resolve(__dirname, '../dist')
const list = scanDirFiles(distPath)
const listFilename = 'nodeget-theme-files.json'
list.push(listFilename)
writeFileSync(resolve(distPath, listFilename), JSON.stringify(list, null, 2) + '\n')
