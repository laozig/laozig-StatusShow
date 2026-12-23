import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import themeTemplate from '../nodeget-theme.json' with { type: 'json' }
import pkg from '../package.json' with { type: 'json' }
import { buildDefaultConfig } from '../config/default.mjs'

themeTemplate.version = pkg.version
const defaultConfig = buildDefaultConfig()

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const themeConfigPath = resolve(projectRoot, 'dist/nodeget-theme.json')
const userConfigPath = resolve(projectRoot, 'dist/config.json')
const swPath = resolve(projectRoot, 'dist/sw.js')

writeFileSync(themeConfigPath, JSON.stringify(themeTemplate, null, 2) + '\n', 'utf-8')

// 写入占位 config.json（随主题包发布，site_tokens 用占位符，不泄露真实凭据）
const placeholderConfig = {
  user_preferences: defaultConfig.user_preferences,
  site_tokens: [
    {
      name: 'placeholder',
      backend_url: 'wss://your-backend.example.com',
      token: 'YOUR_TOKEN_HERE',
    },
  ],
}
writeFileSync(userConfigPath, JSON.stringify(placeholderConfig, null, 2) + '\n', 'utf-8')
console.log('[build-template-config] wrote placeholder config.json (site_tokens masked)')

// 将当前版本号注入 dist/sw.js 缓存键，发布新版本时自动淘汰旧静态缓存
if (existsSync(swPath)) {
  const swText = readFileSync(swPath, 'utf-8').replace(/__SW_VERSION__/g, pkg.version)
  writeFileSync(swPath, swText, 'utf-8')
  console.log(`[build-template-config] stamped dist/sw.js cache version v${pkg.version}`)
}
