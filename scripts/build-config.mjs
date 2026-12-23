import { writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig } from '../config/index.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// 真实配置写入 config.real.json（含 token，仅本地部署用，不进主题包 zip）
const realConfigPath = resolve(projectRoot, 'dist/config.real.json')
const finalConfig = buildConfig()
writeFileSync(realConfigPath, JSON.stringify(finalConfig, null, 2) + '\n')
console.log(`[build-config] wrote ${finalConfig.site_tokens.length} site_tokens to ${realConfigPath} (real config, excluded from zip)`)
