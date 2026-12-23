import { register } from 'node:module'

const loaderSource = `
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve as resolvePath, dirname } from 'node:path'

export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\\.[a-z0-9]+$/i.test(specifier) &&
    context.parentURL
  ) {
    const base = dirname(fileURLToPath(context.parentURL))
    for (const ext of ['.ts', '.tsx', '.mjs', '.js']) {
      const candidate = resolvePath(base, specifier + ext)
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true }
      }
    }
  }
  return nextResolve(specifier, context)
}
`

register(`data:text/javascript;base64,${Buffer.from(loaderSource).toString('base64')}`, import.meta.url)
