// 引用计数式 body 滚动锁：多个弹层叠加或切换时不会互相破坏，且补偿滚动条宽度避免页面横向抖动。

let lockCount = 0
let savedOverflow = ''
let savedPaddingRight = ''

export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {}

  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow
    savedPaddingRight = document.body.style.paddingRight
    const scrollbarW = window.innerWidth - document.documentElement.clientWidth
    if (scrollbarW > 0) {
      const curPad = parseFloat(getComputedStyle(document.body).paddingRight) || 0
      document.body.style.paddingRight = `${curPad + scrollbarW}px`
    }
    document.body.style.overflow = 'hidden'
  }
  lockCount++

  let released = false
  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow
      document.body.style.paddingRight = savedPaddingRight
    }
  }
}
