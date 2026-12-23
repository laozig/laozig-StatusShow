import { memo } from 'react'
import { GitCompareArrows, X } from 'lucide-react'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { deriveUsage, displayName } from '../utils/derive'
import { bytes, pct, uptime } from '../utils/format'
import type { Node } from '../types'

interface Props {
  nodes: Map<string, Node>
  selected: string[]
  compareMode?: boolean
  onToggle: (uuid: string) => void
  onClear: () => void
  onExit?: () => void
}

export const NodeCompareBar = memo(function NodeCompareBar({
  nodes,
  selected,
  compareMode = false,
  onToggle,
  onClear,
  onExit,
}: Props) {
  const valid = selected
    .map(uuid => nodes.get(uuid))
    .filter((n): n is Node => Boolean(n && !n.meta?.hidden))
  if (!compareMode && valid.length === 0) return null

  return (
    <div className="card-glass rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2.5 text-xs animate-slide-up">
      <GitCompareArrows className="h-3.5 w-3.5 text-primary shrink-0" />
      <span className="text-muted-foreground shrink-0 font-medium">对比模式</span>
      <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
        {valid.length === 0 ? (
          <span className="text-muted-foreground">点击任意节点加入对比（至少选择 2 台）</span>
        ) : (
          <>
            {valid.map(node => (
              <button
                key={node.uuid}
                type="button"
                onClick={() => onToggle(node.uuid)}
                title={`移出对比: ${displayName(node)}`}
                className="inline-flex items-center gap-1 rounded-md border border-transparent bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground hover:bg-destructive/20 hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="max-w-[140px] truncate">{displayName(node)}</span>
                <X className="h-2.5 w-2.5 shrink-0" />
              </button>
            ))}
            {valid.length === 1 && (
              <span className="text-[11px] text-muted-foreground">再选 1 台即可展开对比</span>
            )}
          </>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0 ml-auto">
        {valid.length > 0 && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={onClear}>
            清除
          </Button>
        )}
        {compareMode && onExit && (
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onExit}>
            退出对比
          </Button>
        )}
      </div>
    </div>
  )
})

export const ComparePanel = memo(function ComparePanel({ nodes, uuids }: { nodes: Map<string, Node>; uuids: string[] }) {
  if (uuids.length < 2) return null

  const data = uuids
    .map(uuid => {
      const node = nodes.get(uuid)
      if (!node || node.meta?.hidden) return null
      const u = deriveUsage(node)
      const d = node.dynamic
      return { node, uuid, usage: u, dynamic: d }
    })
    .filter(Boolean) as Array<{ node: Node; uuid: string; usage: ReturnType<typeof deriveUsage>; dynamic: Node['dynamic'] }>

  if (data.length < 2) return null

  const fields = [
    { label: '状态', render: (d: typeof data[0]) => (d.node.online ? '🟢 在线' : '🔴 离线') },
    { label: 'CPU', render: (d: typeof data[0]) => pct(d.usage.cpu) },
    { label: '内存', render: (d: typeof data[0]) => pct(d.usage.mem) },
    { label: '内存用量', render: (d: typeof data[0]) => (d.usage.memTotal ? `${bytes(d.usage.memUsed)} / ${bytes(d.usage.memTotal)}` : '—') },
    { label: '磁盘', render: (d: typeof data[0]) => pct(d.usage.disk) },
    { label: '磁盘用量', render: (d: typeof data[0]) => (d.usage.diskTotal ? `${bytes(d.usage.diskUsed)} / ${bytes(d.usage.diskTotal)}` : '—') },
    { label: '下行', render: (d: typeof data[0]) => `${bytes(d.usage.netIn || 0)}/s` },
    { label: '上行', render: (d: typeof data[0]) => `${bytes(d.usage.netOut || 0)}/s` },
    { label: '在线时长', render: (d: typeof data[0]) => uptime(d.usage.uptime) },
    { label: '地区', render: (d: typeof data[0]) => d.node.meta?.region || '--' },
  ]

  return (
    <div className="card-glass rounded-xl overflow-hidden animate-slide-up">
      <div className="px-4 py-3 border-b border-border/50">
        <div className="flex items-center gap-2">
          <GitCompareArrows className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">节点对比</span>
          <Badge variant="secondary" className="text-[10px]">{data.length} 节点</Badge>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border/50">
              <th className="px-4 py-2 text-left text-muted-foreground font-medium whitespace-nowrap">指标</th>
              {data.map(d => (
                <th key={d.uuid} className="px-4 py-2 text-left font-medium whitespace-nowrap">
                  {displayName(d.node)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map(f => (
              <tr key={f.label} className="border-b border-border/30 last:border-0">
                <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">{f.label}</td>
                {data.map(d => (
                  <td key={d.uuid} className="px-4 py-2 font-mono whitespace-nowrap">{f.render(d)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
})
