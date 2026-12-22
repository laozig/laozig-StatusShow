import type { NodeMeta } from '../types'

const DAY_MS = 86400000

export function remainingDays(expireTime: string) {
  if (!expireTime) return null
  const trimmed = expireTime.trim()
  if (!trimmed) return null
  // 纯日期 YYYY-MM-DD 按本地午夜解析,避免 UTC 偏移导致差一天
  const dateOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed)
  const exp = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])).getTime()
    : new Date(trimmed).setHours(0, 0, 0, 0)
  if (!Number.isFinite(exp)) return null
  const today = new Date().setHours(0, 0, 0, 0)
  return Math.round((exp - today) / DAY_MS)
}

export function remainingValue(meta: NodeMeta) {
  if (!Number.isFinite(meta.price) || meta.price <= 0) return 0
  const days = remainingDays(meta.expireTime)
  if (days == null || days <= 0) return 0
  const cycle = Number.isFinite(meta.priceCycle) && meta.priceCycle > 0 ? meta.priceCycle : 30
  const ratio = Math.min(days / cycle, 1)
  return meta.price * ratio
}

export function cycleProgress(meta: NodeMeta) {
  const days = remainingDays(meta.expireTime)
  if (days == null || days <= 0) return 0
  const cycle = Number.isFinite(meta.priceCycle) && meta.priceCycle > 0 ? meta.priceCycle : 30
  if (days >= cycle) return 100
  return Math.round((days / cycle) * 100)
}

export function hasCost(meta: NodeMeta) {
  return (Number.isFinite(meta.price) && meta.price > 0) || !!meta.expireTime
}
