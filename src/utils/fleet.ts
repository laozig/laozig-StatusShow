import { deriveUsage } from './derive'
import { remainingDays } from './cost'
import type { Node } from '../types'

export interface FleetStats {
  total: number
  online: number
  offline: number
  health: number
  netIn: number
  netOut: number
  totalRecv: number
  totalTrans: number
  totalTraffic: number
  latestTs: number
  countries: number
  expiryWarning: number
  expired: number
}

const finiteNonNeg = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0

export function computeFleetStats(nodes: Map<string, Node>): FleetStats {
  let online = 0
  let offline = 0
  let netIn = 0
  let netOut = 0
  let totalRecv = 0
  let totalTrans = 0
  let latestTs = 0
  let expiryWarning = 0
  let expired = 0
  const countries = new Set<string>()

  for (const n of nodes.values()) {
    if (n.meta?.hidden) continue

    if (n.online) {
      online++
      const u = deriveUsage(n)
      netIn += finiteNonNeg(u.netIn)
      netOut += finiteNonNeg(u.netOut)
      if (typeof u.ts === 'number' && Number.isFinite(u.ts) && u.ts > latestTs) {
        latestTs = u.ts
      }
    } else {
      offline++
    }

    totalRecv += finiteNonNeg(n.dynamic?.total_received)
    totalTrans += finiteNonNeg(n.dynamic?.total_transmitted)

    const c = n.meta?.region?.trim().toUpperCase()
    if (c && /^[A-Z]{2}$/.test(c)) countries.add(c)

    if (n.meta?.expireTime) {
      const days = remainingDays(n.meta.expireTime)
      if (days != null) {
        if (days < 0) expired++
        else if (days <= 7) expiryWarning++
      }
    }
  }

  const total = online + offline
  const health = total > 0 ? (online / total) * 100 : 0

  return {
    total,
    online,
    offline,
    health,
    netIn,
    netOut,
    totalRecv,
    totalTrans,
    totalTraffic: totalRecv + totalTrans,
    latestTs,
    countries: countries.size,
    expiryWarning,
    expired,
  }
}
