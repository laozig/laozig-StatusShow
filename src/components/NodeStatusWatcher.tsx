import { useEffect, useRef } from 'react'
import { useToast } from './Toast'
import { displayName } from '../utils/derive'
import type { Node } from '../types'

interface Props {
  nodes: Map<string, Node>
  loading?: boolean
}

let askedPermission = false

/** 节点离线时发浏览器原生通知(权限按需申请,失败静默) */
function nativeNotify(title: string, body: string) {
  if (typeof Notification === 'undefined') return
  const fire = () => {
    try { new Notification(title, { body, tag: 'nodeget-status' }) } catch { /* ignore */ }
  }
  if (Notification.permission === 'granted') {
    fire()
  } else if (Notification.permission === 'default' && !askedPermission) {
    askedPermission = true
    Notification.requestPermission().then(p => { if (p === 'granted') fire() }).catch(() => {})
  }
}

export function NodeStatusWatcher({ nodes, loading = false }: Props) {
  const prevRef = useRef<Map<string, boolean>>(new Map())
  const { addToast } = useToast()
  const initialRef = useRef(true)

  useEffect(() => {
    const visible: Node[] = []
    for (const node of nodes.values()) {
      if (!node.meta?.hidden) visible.push(node)
    }

    if (visible.length === 0) {
      if (nodes.size === 0) {
        initialRef.current = true
        prevRef.current = new Map()
      }
      return
    }

    // 首次启动未完成加载前只静默建立基线，避免初始批到达时触发通知风暴
    if (loading || initialRef.current) {
      const map = new Map<string, boolean>()
      for (const node of visible) map.set(node.uuid, node.online)
      prevRef.current = map
      if (!loading) initialRef.current = false
      return
    }

    const prev = prevRef.current
    const onlineNodes: Node[] = []
    const offlineNodes: Node[] = []

    for (const node of visible) {
      const wasOnline = prev.get(node.uuid)
      if (wasOnline === undefined) continue
      if (wasOnline !== node.online) {
        if (node.online) onlineNodes.push(node)
        else offlineNodes.push(node)
      }
    }

    const next = new Map<string, boolean>()
    for (const node of visible) next.set(node.uuid, node.online)
    prevRef.current = next

    const onlines = onlineNodes.length
    const offlines = offlineNodes.length
    const changes = onlines + offlines

    if (changes > 0) {
      if (changes === 1) {
        if (onlines === 1) {
          addToast({ type: 'success', title: '节点上线', message: displayName(onlineNodes[0]) })
        } else {
          const name = displayName(offlineNodes[0])
          addToast({ type: 'error', title: '节点离线', message: name })
          nativeNotify('🔴 节点离线', name)
        }
      } else {
        addToast({
          type: 'warning',
          title: `${changes} 个节点状态变更`,
          message: `${onlines} 上线 · ${offlines} 离线`,
        })
        if (offlines > 0) {
          nativeNotify(`🔴 ${offlines} 个节点离线`, offlineNodes.map(displayName).slice(0, 5).join('、'))
        }
      }
    }
  }, [nodes, loading, addToast])

  return null
}
