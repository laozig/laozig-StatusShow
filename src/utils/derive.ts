import type { Node, Usage } from '../types'

const nonNeg = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined

const pos = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0

export function deriveUsage(node: Node): Usage {
  const d = node.dynamic
  const memUsedRaw = nonNeg(d?.used_memory)
  const memUsed = memUsedRaw ?? 0
  const memTotal = pos(d?.total_memory)
  const diskTotal = pos(d?.total_space)
  const availSpace = nonNeg(d?.available_space)
  const diskUsed =
    diskTotal > 0 && availSpace !== undefined
      ? Math.max(0, Math.min(diskTotal, diskTotal - availSpace))
      : 0
  const cpuRaw = nonNeg(d?.cpu_usage)
  return {
    cpu: cpuRaw !== undefined ? Math.min(100, cpuRaw) : undefined,
    mem: memTotal > 0 && memUsedRaw !== undefined ? Math.min(100, (memUsed / memTotal) * 100) : undefined,
    memUsed,
    memTotal,
    disk: diskTotal > 0 && availSpace !== undefined ? (diskUsed / diskTotal) * 100 : undefined,
    diskUsed,
    diskTotal,
    netIn: nonNeg(d?.receive_speed),
    netOut: nonNeg(d?.transmit_speed),
    uptime: nonNeg(d?.uptime),
    ts: pos(d?.timestamp) || undefined,
  }
}

export function displayName(node: Node) {
  return node.meta?.name || node.static?.system?.system_host_name || node.uuid.slice(0, 8)
}

export function cpuLabel(node: Node) {
  const cpu = node.static?.cpu
  const phys = typeof cpu?.physical_cores === 'number' && cpu.physical_cores > 0 ? cpu.physical_cores : null
  const logi = typeof cpu?.logical_cores === 'number' && cpu.logical_cores > 0 ? cpu.logical_cores : null
  const cores = phys ?? logi ?? (cpu?.per_core?.length || null)
  const brand = cpu?.brand || cpu?.per_core?.[0]?.brand || ''
  const parts: string[] = []
  if (cores) parts.push(`${cores} 核`)
  if (brand) parts.push(brand)
  return parts.join(' · ')
}

export function osLabel(node: Node) {
  const s = node.static?.system
  if (!s) return ''
  if (s.system_os_long_version) return s.system_os_long_version
  return [s.system_name, s.system_os_version || s.system_version].filter(Boolean).join(' ')
}

const LOGO_BASE = `${import.meta.env?.BASE_URL ?? './'}linux-logo-icon/`

const DISTROS: { file: string; match: (string | RegExp)[] }[] = [
  { file: 'archlinux.svg', match: ['archlinux', 'arch linux', /\barch\b/] },
  { file: 'manjaro.svg', match: ['manjaro'] },
  { file: 'kali.svg', match: ['kali'] },
  { file: 'ubuntu.svg', match: ['ubuntu'] },
  { file: 'mint.svg', match: ['mint'] },
  { file: 'debian.svg', match: ['debian'] },
  { file: 'alpinelinux-icon.svg', match: ['alpine'] },
  { file: 'fedora.svg', match: ['fedora'] },
  { file: 'rocky.svg', match: ['rocky'] },
  { file: 'oracle.svg', match: ['oracle'] },
  { file: 'redhat.svg', match: ['red hat', 'redhat', 'rhel', 'almalinux'] },
  { file: 'centos.svg', match: ['centos'] },
  { file: 'gentoo.svg', match: ['gentoo'] },
  { file: 'nixos.svg', match: ['nixos', /\bnix\b/] },
  { file: 'zorin.svg', match: ['zorin'] },
  { file: 'freebsd.svg', match: ['freebsd', /\bbsd\b/] },
  { file: 'windows.svg', match: ['windows', 'microsoft'] },
]

export function distroLogo(node: Node) {
  const s = node.static?.system
  const hay = [s?.distribution_id, s?.system_name, s?.system_os_version, s?.system_version]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .trim()
  if (!hay) return ''
  for (const { file, match } of DISTROS) {
    if (match.some(k => (typeof k === 'string' ? hay.includes(k) : k.test(hay)))) {
      return `${LOGO_BASE}${file}`
    }
  }
  return `${LOGO_BASE}linux.svg`
}

const VIRT_LABELS: Record<string, string> = {
  kvm: 'KVM',
  lxc: 'LXC',
  openvz: 'OpenVZ',
  vmware: 'VMware',
  hyperv: 'Hyper-V',
  'hyper-v': 'Hyper-V',
  xen: 'Xen',
  docker: 'Docker',
  wsl: 'WSL',
  dedicated: '独服',
}

function normalizeVirt(raw: string) {
  const key = raw.toLowerCase().trim()
  if (!key || key === 'none') return ''
  return VIRT_LABELS[key] || raw
}

export function virtLabel(node: Node) {
  const fromKv = node.meta?.virtualization
  if (fromKv) {
    const v = normalizeVirt(String(fromKv))
    if (v) return v
  }
  const fromApi = node.static?.system?.virtualization
  if (fromApi) {
    const v = normalizeVirt(String(fromApi))
    if (v) return v
  }
  return detectVirt(node)
}

function detectVirt(node: Node) {
  const s = node.static?.system
  const cpu = node.static?.cpu
  const kernel = (s?.system_kernel_version || s?.system_kernel || '').toLowerCase()
  const brand = (cpu?.brand || cpu?.per_core?.[0]?.brand || '').toLowerCase()

  if (kernel.includes('microsoft') || kernel.includes('wsl')) return 'WSL'
  if (kernel.includes('pve')) return 'Proxmox'
  if (brand.includes('hyper-v') || brand.includes('microsoft hyper')) return 'Hyper-V'
  if (brand.includes('vmware')) return 'VMware'
  if (brand.includes('xen')) return 'Xen'
  if (brand.includes('kvm') || brand.includes('qemu')) return 'KVM'
  if (/-aws|-azure|-gcp|-oracle/.test(kernel)) return 'KVM'
  return ''
}
