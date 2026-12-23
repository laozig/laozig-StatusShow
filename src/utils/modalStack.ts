import { useEffect, useRef } from 'react'

type Entry = { id: number; handler: () => void }

let nextId = 1
const stack: Entry[] = []
let attached = false

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  const top = stack[stack.length - 1]
  if (!top) return
  e.preventDefault()
  top.handler()
}

function ensureAttached() {
  if (attached || typeof document === 'undefined') return
  document.addEventListener('keydown', onKeyDown)
  attached = true
}

function maybeDetach() {
  if (!attached || stack.length > 0 || typeof document === 'undefined') return
  document.removeEventListener('keydown', onKeyDown)
  attached = false
}

export function pushEscapeHandler(handler: () => void): () => void {
  ensureAttached()
  const id = nextId++
  stack.push({ id, handler })
  return () => {
    const idx = stack.findIndex(e => e.id === id)
    if (idx >= 0) stack.splice(idx, 1)
    maybeDetach()
  }
}

export function useEscapeHandler(handler: () => void, active = true) {
  const ref = useRef(handler)
  ref.current = handler

  useEffect(() => {
    if (!active) return
    return pushEscapeHandler(() => ref.current())
  }, [active])
}
