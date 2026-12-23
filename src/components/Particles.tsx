import { memo, useEffect, useRef } from 'react'
import { useAppearance } from '../hooks/useAppearance'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  opacity: number
  fill: string
}

// 从 --primary(格式 "H S% L%")解析色相,使粒子跟随当前强调色
function accentHue(fallback = 189): number {
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
  const h = parseFloat(raw.split(/\s+/)[0])
  return Number.isFinite(h) ? h : fallback
}

// 目标 ~45fps（22ms 间隔），既流畅又避免 120/144Hz 屏幕无谓空转
const FRAME_INTERVAL_MS = 22

export const Particles = memo(function Particles({ enabled }: { enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)
  const particlesRef = useRef<Particle[]>([])
  const { accent, resolvedMode, preset } = useAppearance()
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    if (!enabled || reduced) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const base = accentHue()
    const isDark = resolvedMode === 'dark'
    const dotL = isDark ? '70%' : '45%'
    const lineL = isDark ? '60%' : '38%'
    let hidden = document.visibilityState !== 'visible'
    let width = window.innerWidth
    let height = window.innerHeight
    let resizeTimer: ReturnType<typeof setTimeout> | null = null

    const initParticles = (w: number, h: number) => {
      // 上限封顶:大屏(4K)按面积会产出上千粒子,连线是 O(n²),必须设上限
      const count = Math.min(Math.floor((w * h) / 20000), 110)
      const particles: Particle[] = []
      for (let i = 0; i < count; i++) {
        const opacity = Math.random() * 0.4 + 0.1
        const alpha = isDark ? opacity * 0.6 : opacity * 0.85
        const hue = (base + (Math.random() * 50 - 25) + 360) % 360
        particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 18, // 像素/秒（帧率无关）
          vy: (Math.random() - 0.5) * 18,
          size: Math.random() * 1.9 + 0.6,
          opacity,
          fill: `hsla(${hue.toFixed(0)}, 80%, ${dotL}, ${alpha.toFixed(3)})`,
        })
      }
      return particles
    }

    const applySize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      particlesRef.current = initParticles(width, height)
    }
    applySize()

    const onResize = () => {
      if (resizeTimer != null) clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        resizeTimer = null
        applySize()
      }, 150)
    }

    // 3 档透明度的批量连线样式，大幅减少每帧 stroke() 与字符串分配次数
    const edgeStyles = [
      `hsla(${base.toFixed(0)}, 80%, ${lineL}, ${isDark ? 0.03 : 0.025})`,
      `hsla(${base.toFixed(0)}, 80%, ${lineL}, ${isDark ? 0.055 : 0.045})`,
      `hsla(${base.toFixed(0)}, 80%, ${lineL}, ${isDark ? 0.085 : 0.065})`,
    ]
    const maxDist = 115
    const maxDistSq = maxDist * maxDist
    const t1 = (maxDist * 0.35) ** 2
    const t2 = (maxDist * 0.7) ** 2

    let lastTs = performance.now()

    const draw = (now: number) => {
      animRef.current = 0
      if (hidden) return

      const elapsed = now - lastTs
      if (elapsed < FRAME_INTERVAL_MS) {
        animRef.current = requestAnimationFrame(draw)
        return
      }
      const dt = Math.min(elapsed, 64) / 1000
      lastTs = now

      ctx.clearRect(0, 0, width, height)
      const particles = particlesRef.current

      for (const p of particles) {
        p.x += p.vx * dt
        p.y += p.vy * dt

        if (p.x < 0) p.x = width
        else if (p.x > width) p.x = 0
        if (p.y < 0) p.y = height
        else if (p.y > height) p.y = 0

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = p.fill
        ctx.fill()
      }

      // 分桶批量绘制连线
      const buckets: [number[], number[], number[]] = [[], [], []]
      for (let i = 0; i < particles.length; i++) {
        const pi = particles[i]
        for (let j = i + 1; j < particles.length; j++) {
          const pj = particles[j]
          const dx = pi.x - pj.x
          const dy = pi.y - pj.y
          const distSq = dx * dx + dy * dy
          if (distSq < maxDistSq) {
            const b = distSq < t1 ? 2 : distSq < t2 ? 1 : 0
            buckets[b].push(pi.x, pi.y, pj.x, pj.y)
          }
        }
      }

      ctx.lineWidth = 0.6
      for (let b = 0; b < 3; b++) {
        const segs = buckets[b]
        if (!segs.length) continue
        ctx.beginPath()
        for (let k = 0; k < segs.length; k += 4) {
          ctx.moveTo(segs[k], segs[k + 1])
          ctx.lineTo(segs[k + 2], segs[k + 3])
        }
        ctx.strokeStyle = edgeStyles[b]
        ctx.stroke()
      }

      animRef.current = requestAnimationFrame(draw)
    }

    // ⚡ 标签页隐藏时暂停 RAF（Firefox 后台不会自动停掉 RAF）
    const onVisible = () => {
      hidden = document.visibilityState !== 'visible'
      if (!hidden && !animRef.current) {
        lastTs = performance.now()
        animRef.current = requestAnimationFrame(draw)
      }
    }

    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisible)
    animRef.current = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(animRef.current)
      animRef.current = 0
      if (resizeTimer != null) clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, accent, resolvedMode, preset, reduced])

  if (!enabled || reduced) return null
  return <canvas ref={canvasRef} className="particles-canvas" aria-hidden />
})
