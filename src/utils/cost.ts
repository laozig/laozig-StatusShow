import type { NodeMeta } from '../types'

const DAY_MS = 86400000
// 超过 10 年的到期时间视为永久/买断，避免异常放大剩余价值汇总
const MAX_PRORATED_DAYS = 3650

export function remainingDays(expireTime: string) {
  if (!expireTime) return null
  const trimmed = expireTime.trim()
  if (!trimmed) return null
  // 纯日期 YYYY-MM-DD 按本地午夜解析，并校验真实日历日期（拒绝 2026-02-31 静默进位）
  const dateOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed)
  let exp: number
  if (dateOnly) {
    const y = Number(dateOnly[1])
    const m = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    const d = new Date(y, m - 1, day)
    if (d.getFullYear() !== y || d.getMonth() !== m - 1 || d.getDate() !== day) return null
    exp = d.getTime()
  } else {
    const parsed = new Date(trimmed)
    if (!Number.isFinite(parsed.getTime())) return null
    parsed.setHours(0, 0, 0, 0)
    exp = parsed.getTime()
  }
  if (!Number.isFinite(exp)) return null
  const today = new Date().setHours(0, 0, 0, 0)
  return Math.round((exp - today) / DAY_MS)
}

export function remainingValue(meta: NodeMeta) {
  if (!Number.isFinite(meta.price) || meta.price <= 0) return 0
  if (!Number.isFinite(meta.priceCycle) || meta.priceCycle <= 0) return 0
  const days = remainingDays(meta.expireTime)
  if (days == null || days <= 0 || days > MAX_PRORATED_DAYS) return 0
  return meta.price * (days / meta.priceCycle)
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
