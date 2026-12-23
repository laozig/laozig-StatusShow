import test from 'node:test'
import assert from 'node:assert/strict'
import { remainingDays, remainingValue, cycleProgress, hasCost } from '../src/utils/cost.ts'
import { normalizeCurrency, convert, formatMoney } from '../src/utils/currency.ts'
import { buildMonotonePath, computeLatencyStats, formatLatencyAxisTime, latencyQuality, latencyYDomain, niceYTicks, seriesColor } from '../src/utils/latency.ts'
import { computeFleetStats } from '../src/utils/fleet.ts'
import type { Node, NodeMeta } from '../src/types.ts'

function futureDate(offsetDays: number): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function makeMeta(overrides: Partial<NodeMeta> = {}): NodeMeta {
  return {
    name: 'test-node',
    region: 'US',
    tags: [],
    price: 0,
    priceUnit: '$',
    priceCycle: 30,
    expireTime: '',
    order: 0,
    hidden: false,
    ...overrides,
  }
}

test('cost: remainingDays validates real calendar dates and offsets', () => {
  assert.equal(remainingDays(''), null)
  assert.equal(remainingDays('2026-02-31'), null)
  assert.equal(remainingDays('not-a-date'), null)
  assert.equal(remainingDays(futureDate(0)), 0)
  assert.equal(remainingDays(futureDate(15)), 15)
  assert.equal(remainingDays(futureDate(-3)), -3)
})

test('cost: remainingValue, cycleProgress, and hasCost handle edge cases', () => {
  const active = makeMeta({ price: 30, priceCycle: 30, expireTime: futureDate(15) })
  assert.equal(remainingValue(active), 15)
  assert.equal(cycleProgress(active), 50)
  assert.equal(hasCost(active), true)

  const expired = makeMeta({ price: 30, priceCycle: 30, expireTime: futureDate(-2) })
  assert.equal(remainingValue(expired), 0)
  assert.equal(cycleProgress(expired), 0)

  const perpetual = makeMeta({ price: 100, priceCycle: 365, expireTime: futureDate(4000) })
  assert.equal(remainingValue(perpetual), 0)

  const empty = makeMeta()
  assert.equal(hasCost(empty), false)
})

test('currency: normalizeCurrency resolves aliases without greedy collisions', () => {
  assert.equal(normalizeCurrency('$'), 'USD')
  assert.equal(normalizeCurrency('¥'), 'CNY')
  assert.equal(normalizeCurrency('RMB'), 'CNY')
  assert.equal(normalizeCurrency('JP¥'), 'JPY')
  assert.equal(normalizeCurrency('日元'), 'JPY')
  assert.equal(normalizeCurrency('HK$'), 'HKD')
  assert.equal(normalizeCurrency('NT$'), 'TWD')
  assert.equal(normalizeCurrency('€'), 'EUR')
  assert.equal(normalizeCurrency('₺'), 'TRY')
  assert.equal(normalizeCurrency('unknown'), 'USD')
})

test('currency: convert and formatMoney produce stable output', () => {
  assert.equal(convert(10, 'USD', 'USD'), 10)
  assert.ok(convert(10, 'USD', 'CNY') > 50)
  assert.equal(formatMoney(12.345, 'USD'), '$12.35')
  assert.equal(formatMoney(1500, 'JPY', 0), '¥1,500')
})

test('latency: quality tiers, adaptive Y domain, and deterministic series colors', () => {
  assert.equal(latencyQuality(null).tier, -1)
  assert.equal(latencyQuality(25).tier, 0)
  assert.equal(latencyQuality(80).tier, 1)
  assert.equal(latencyQuality(120).tier, 2)
  assert.equal(latencyQuality(200).tier, 3)
  assert.equal(latencyQuality(320).tier, 4)

  const yd = latencyYDomain(
    [
      { t: 1, s1: 20 },
      { t: 2, s1: 25 },
      { t: 3, s1: 30 },
      { t: 4, s1: 5000 },
    ],
    ['s1'],
    'ping',
  )
  assert.ok(yd.cap >= 30 && yd.cap < 5000)
  assert.equal(yd.outliers, 1)
  assert.equal(yd.max, 5000)

  assert.equal(seriesColor(0), seriesColor(0))
  assert.notEqual(seriesColor(0), seriesColor(1))
})

test('latency: buildMonotonePath handles empty, 1pt, 2pt, and monotone-X cubic segments', () => {
  assert.equal(buildMonotonePath([]), '')
  assert.equal(buildMonotonePath([{ x: 10, y: 20 }]), 'M10.0,20.0')
  assert.equal(buildMonotonePath([{ x: 0, y: 10 }, { x: 10, y: 30 }]), 'M0.0,10.0L10.0,30.0')

  const multi = buildMonotonePath([
    { x: 0, y: 100 },
    { x: 10, y: 50 },
    { x: 20, y: 50 },
    { x: 30, y: 10 },
  ])
  assert.ok(multi.startsWith('M0.0,100.0C'))
  assert.ok(!multi.includes('NaN'))
  assert.ok(multi.endsWith('30.0,10.0'))
})

test('latency: niceYTicks and formatLatencyAxisTime produce clean scales and cross-day labels', () => {
  const s1 = niceYTicks(75, 4)
  assert.equal(s1.top, 80)
  assert.deepEqual(s1.ticks, [0, 20, 40, 60, 80])

  const s2 = niceYTicks(180, 4)
  assert.equal(s2.top, 200)
  assert.deepEqual(s2.ticks, [0, 50, 100, 150, 200])

  const t1 = new Date(2026, 11, 22, 23, 30).getTime()
  const t2 = new Date(2026, 11, 23, 0, 30).getTime()
  const t3 = new Date(2026, 11, 23, 3, 30).getTime()
  const span24h = 24 * 60 * 60 * 1000
  const span1h = 60 * 60 * 1000

  assert.equal(formatLatencyAxisTime(t1, span1h), '23:30')
  assert.equal(formatLatencyAxisTime(t1, span24h), '12-22 23:30')
  assert.equal(formatLatencyAxisTime(t2, span24h, t1), '12-23 00:30')
  assert.equal(formatLatencyAxisTime(t3, span24h, t2), '03:30')

  const stats = computeLatencyStats(
    [
      { timestamp: 1000, cron_source: 's1', success: true, task_event_result: { ping: 10 } },
      { timestamp: 2000, cron_source: 's1', success: true, task_event_result: { ping: 20 } },
      { timestamp: 3000, cron_source: 's1', success: true, task_event_result: { ping: 30 } },
      { timestamp: 4000, cron_source: 's1', success: true, task_event_result: { ping: 100 } },
      { timestamp: 5000, cron_source: 's1', success: false, task_event_result: {} },
    ] as any,
    'ping',
  )
  assert.equal(stats.length, 1)
  assert.equal(stats[0].min, 10)
  assert.equal(stats[0].max, 100)
  assert.equal(stats[0].p95, 100)
  assert.equal(stats[0].lossRate, 20)
})

test('fleet: computeFleetStats aggregates online, hidden, countries, and expiry', () => {
  const nodes = new Map<string, Node>()
  nodes.set('n1', {
    uuid: 'n1',
    online: true,
    meta: makeMeta({ region: 'US', expireTime: futureDate(5) }),
    dynamic: {
      cpu_usage: 10,
      mem_used: 100,
      mem_total: 1000,
      swap_used: 0,
      swap_total: 0,
      disk_used: 10,
      disk_total: 100,
      net_in: 1000,
      net_out: 2000,
      total_received: 5000,
      total_transmitted: 6000,
      uptime: 100,
      load: [0.1, 0.1, 0.1],
      ts: 1700000000000,
    },
  } as Node)
  nodes.set('n2', {
    uuid: 'n2',
    online: false,
    meta: makeMeta({ region: 'JP', expireTime: futureDate(-1) }),
    dynamic: {
      total_received: 100,
      total_transmitted: 200,
    },
  } as Node)
  nodes.set('n3', {
    uuid: 'n3',
    online: true,
    meta: makeMeta({ region: 'DE', hidden: true }),
  } as Node)

  const stats = computeFleetStats(nodes)
  assert.equal(stats.total, 2)
  assert.equal(stats.online, 1)
  assert.equal(stats.offline, 1)
  assert.equal(stats.health, 50)
  assert.equal(stats.countries, 2)
  assert.equal(stats.expiryWarning, 1)
  assert.equal(stats.expired, 1)
  assert.equal(stats.totalTraffic, 11300)
})
