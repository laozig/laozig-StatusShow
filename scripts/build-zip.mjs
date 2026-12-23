import { createWriteStream, renameSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ZipArchive } from 'archiver'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const zipFilename = 'NodeGet-StatusShow.zip'
const zipTempPath = resolve(projectRoot, zipFilename)
const zipDistPath = resolve(projectRoot, 'dist', zipFilename)

const zipOutput = createWriteStream(zipTempPath)
const archive = new ZipArchive({ zlib: { level: 9 } })

zipOutput.on('error', err => {
  throw err
})

zipOutput.on('close', () => {
  console.log(`[zip] 压缩完成，总共 ${archive.pointer()} 字节`)
  renameSync(zipTempPath, zipDistPath)
  console.log(`[zip] 移动到 ${zipDistPath}`)
})

archive.on('error', err => {
  throw err
})

archive.pipe(zipOutput)

// 添加 dist 文件夹到压缩包根目录，但排除真实 config.real.json 与 zip 自身
archive.directory(resolve(projectRoot, 'dist'), false, entry => {
  if (entry.name === 'NodeGet-StatusShow.zip' || entry.name === 'config.real.json') {
    return false
  }
  return entry
})

await archive.finalize()
