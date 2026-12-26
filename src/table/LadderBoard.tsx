import { memo, useLayoutEffect, useRef, useState } from 'react'
import { JOKER, type Placement } from '../../shared/protocol'
import { cardLabel, t, useLanguage } from '../i18n'
import { SLIDE_MS, STAGGER_MS, WIDTH, boardLayout, position, tilesFor } from './layout'
import { preferLayers, prepareFlat, suitPaths } from './tile'
import type { createTable } from './tableScene'

interface Props {
  plays: Placement[]
  round: number
  compact?: boolean
}

// Only public placements enter the renderer. The guides behind the cards are
// part of the table and never depend on the viewing player's hand.
function LadderBoard({ plays, round, compact }: Props) {
  useLanguage()
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const fallback = useRef<HTMLDivElement>(null)
  const busyUntil = useRef(0)
  const motion = useRef({ round, starts: new Map<string, number>() })
  const [size, setSize] = useState({ w: 1, h: 1 })
  const [table, setTable] = useState<ReturnType<typeof createTable> | null>(null)
  const short = size.h < 246 && size.w >= size.h
  const layout = boardLayout(size.w / size.h, short)
  const scale = Math.min(size.w / layout.width, size.h / layout.height)
  const width = Math.round(layout.width * scale)
  const height = Math.round(layout.height * scale)

  useLayoutEffect(() => {
    const box = root.current!
    function resize() {
      setSize({ w: box.clientWidth || 1, h: box.clientHeight || 1 })
    }
    resize()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resize)
      return () => window.removeEventListener('resize', resize)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const node = canvas.current!
    const wasLight = document.body.classList.contains('light-board')
    let active = true
    let timer: number
    let renderer: ReturnType<typeof createTable> | null = null
    const useFlat = () => {
      if (!active) return
      document.body.classList.add('light-board')
      window.clearTimeout(timer)
      renderer?.dispose()
      renderer = null
      setTable(null)
    }
    node.addEventListener('webglcontextlost', useFlat)
    // Don't compile shaders or switch surfaces mid-deal, including when a
    // second move arrives while the optional 3D code is downloading.
    const whenSettled = (fn: () => void) => {
      if (!active) return
      const wait = busyUntil.current - performance.now()
      if (wait > 0) timer = window.setTimeout(() => whenSettled(fn), wait + 40)
      else fn()
    }
    if (preferLayers()) useFlat()
    else timer = window.setTimeout(() => whenSettled(() => {
      const context = node.getContext('webgl2', {alpha: true, antialias: true, failIfMajorPerformanceCaveat: true})
      if (!context) return useFlat()
      const info = context.getExtension('WEBGL_debug_renderer_info')
      if (info && /swiftshader|llvmpipe|software|basic render/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
        return useFlat()
      }
      import('./tableScene').then(({ createTable }) => whenSettled(() => {
        if (context.isContextLost()) return useFlat()
        renderer = createTable(node, context)
        setTable(renderer)
      })).catch(useFlat)
    }), 850)
    return () => {
      active = false
      window.clearTimeout(timer)
      if (!wasLight) document.body.classList.remove('light-board')
      node.removeEventListener('webglcontextlost', useFlat)
      renderer?.dispose()
    }
  }, [])

  useLayoutEffect(() => {
    if (width <= 1 || height <= 1) return
    const tiles = tilesFor(plays, layout, round)
    // Finish cold canvas work before starting the clock for new animations.
    const animateLayers = !table && prepareFlat(fallback.current!, tiles, layout)
    const draw = table?.prepare(tiles, layout)
    // Preserve in-flight slides across renderer swaps, resizes and rapid
    // plays. A reconnect to a populated board skips the historical moves.
    if (motion.current.round !== round) motion.current = { round, starts: new Map() }
    const { starts } = motion.current
    const now = performance.now()
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const animate = !reduce && plays.length - starts.size <= 4
    let next = now
    for (const { slot } of plays) {
      if (starts.has(slot)) continue
      starts.set(slot, animate ? next : -Infinity)
      next += STAGGER_MS
    }
    const arrivals = tiles.map(t => starts.get(t.slot)!)
    const finish = Math.max(...arrivals) + SLIDE_MS
    busyUntil.current = finish
    if (animateLayers) {
      animateLayers(arrivals, now)
      return
    }
    let frame = 0
    function render(time: number) {
      draw!(tiles.map((tile, i) => {
        const progress = reduce ? 1 : Math.max(0, Math.min(1, (time - arrivals[i]) / SLIDE_MS))
        return position(tile, layout.height, progress)
      }))
      if (!reduce && time < finish) frame = requestAnimationFrame(render)
    }
    render(now)
    return () => cancelAnimationFrame(frame)
  }, [width, height, layout.width, layout.height, table, plays, round])

  const slots = new Map(plays.map(p => [p.slot, p.card]))
  const summary = plays.map(({ card, slot }) => {
    const label = cardLabel(slot)
    return card === JOKER ? t(`Joker as ${label}`, `ジョーカーで${label}を代用`, `王牌代替${label}`) : label
  }).join(t(', ', '、', '、'))
  const layer = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const
  return <div ref={root} className="ladder-board" role="img"
    aria-label={t('Board: ', '場のカード：', '牌桌：') + (summary || t('Waiting for sevens', '7が出るのを待っています', '等待打出7'))}
    style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', pointerEvents: 'none', contain: 'size layout' }}>
    <div style={{ position: 'relative', width, height }}>
      <svg aria-hidden="true" viewBox={[-layout.width / 2, -layout.height / 2, layout.width, layout.height].join(' ')}
        style={layer} textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="bold">
        {layout.columns.map(({ x, lane }) => <g key={x} transform={'translate(' + x + ' 0)'}>
          <rect x={-WIDTH / 2} y={-layout.height / 2 + 18} width={WIDTH} height={layout.height - 36}
            fill="#001b17" fillOpacity=".18" stroke="#d4e7c9" strokeOpacity=".16" strokeWidth="3" rx="22" />
          {lane.map(({ slot, guide, row, rank, suit }) => {
            const placed = slots.get(slot)
            return <g key={slot} data-slot={slot} data-card={placed} transform={'translate(0 ' + -guide + ')'}>
              {!placed && (row === 0 ? <>
                <rect x={-WIDTH / 2} y={-layout.tileHeight / 2} width={WIDTH} height={layout.tileHeight} rx="14"
                  fill="#ffe3a1" fillOpacity=".055" stroke="#f3d799" strokeWidth="4" strokeOpacity=".65" strokeDasharray="12 10"/>
                <g fill="#ffe6a8" opacity=".78">
                  <text x={short ? -34 : 0} y={short ? 25 : -14} fontSize={short ? 77 : 114}>7</text>
                  <path d={suitPaths[suit]} transform={short ? 'translate(42 0) scale(.61)' : 'translate(0 57) scale(.98)'}/>
                </g>
              </> : <g opacity={compact ? .36 : .29} fill="#d3e3d5">
                <text y="23" fontSize="68">{rank}</text>
                <path d="M-94 0h34 M60 0h34" fill="none" stroke="#d3e3d5" strokeWidth="3"/>
              </g>)}
            </g>
          })}
        </g>)}
      </svg>
      <canvas ref={canvas} style={{ ...layer, visibility: table ? 'visible' : 'hidden' }} />
      {!table && <div ref={fallback} className="flat-cards" style={{ ...layer, overflow: 'hidden' }}/>}
    </div>
  </div>
}

export default memo(LadderBoard, (a, b) =>
  a.round === b.round && a.compact === b.compact && a.plays.length === b.plays.length &&
  a.plays.every((p, i) => p.slot === b.plays[i].slot && p.card === b.plays[i].card && p.playerId === b.plays[i].playerId))
