// agent 上报间隔可能 5-10s,网络抖动也可能导致延迟;
// 45s 阈值避免上报间隔较长的节点被误判离线闪烁
export const OFFLINE_AFTER_MS = 45_000

export function isOnline(timestamp?: number | null, now = Date.now()) {
  return typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0 && now - timestamp < OFFLINE_AFTER_MS
}
