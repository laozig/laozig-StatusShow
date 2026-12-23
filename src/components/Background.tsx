import { memo } from 'react'
import { Particles } from './Particles'

interface Props {
  showParticles?: boolean
}

export const Background = memo(function Background({ showParticles = true }: Props) {
  return (
    <>
      {/* 主题底色与渐变纹理(由 global.css 各 [data-theme] 驱动) */}
      <div className="fixed inset-0 -z-10 bg-soft" aria-hidden />
      {/* 古朴:背景法帖摹本(李白《上阳台帖》草书,按句分列) */}
      <div className="fixed inset-0 -z-10 antique-rubbing pointer-events-none" aria-hidden>
        <div className="antique-rubbing-text">
          <p>山高水长　物象千万</p>
          <p>非有老笔　清壮可穷</p>
          <p>十八日　上阳台书</p>
          <p>太白</p>
        </div>
        {/* 真迹原图层:自定义 CSS 设置 --antique-tie-image 后显示 */}
        <div className="antique-tie" />
      </div>
      {/* 动态粒子背景 */}
      {showParticles && <Particles enabled={true} />}
    </>
  )
})
