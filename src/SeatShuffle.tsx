import { useLayoutEffect, useRef, useState } from 'react'
import { Crown, Shuffle } from 'lucide-react'
import { SEAT_SHUFFLE_MS, SUITS, type RoomView } from '../shared/protocol'
import { Avatar } from './Avatar'
import { t } from './i18n'
import { cue } from './sound'
import { suitPaths } from './table/tile'
import './seatShuffle.css'

const revealAt = 2650

// Work in the play area's local coordinates. These stay horizontal even
// when the player's phone is portrait-locked and the room is rotated.
function seats(width: number, height: number, count: number) {
  const layouts = [count, Math.ceil(count / 2), 2].map(columns => {
    const rows = Math.ceil(count / columns)
    const maxHeight = height / (rows * 1.19)
    const w = Math.min(width / (columns * 1.1), maxHeight)
    const h = Math.min(w * 1.61, maxHeight)
    return { columns, rows, w, h }
  })
  // Favor one long row on a TV and wrap to larger cards on portrait tablets.
  const { columns, rows, w, h } = layouts.reduce((best, l) =>
    l.w * l.h > best.w * best.h * 1.22 ? l : best)
  function point(i: number) {
    const row = Math.floor(i / columns)
    const length = Math.min(count - row * columns, columns)
    return {
      x: (i % columns - (length - 1) / 2) * w * 1.1,
      y: (row - (rows - 1) / 2) * h * 1.19,
    }
  }
  return { w, h, point }
}

function pose(x: number, y: number, tilt = 0, scale = 1) {
  return 'translate(' + x + 'px,' + y + 'px) rotate(' + tilt + 'deg) scale(' + scale + ')'
}

// A long name borrows the lower corner of the card. Measure in local
// coordinates so rotation and the flight's scale don't affect the fit.
function fitNames(stage: HTMLElement) {
  const names = stage.querySelectorAll<HTMLElement>('.shuffle-name')
  for (const name of names) {
    name.parentElement!.classList.remove('wide-name')
    name.style.removeProperty('font-size')
  }
  for (const name of names) {
    const paper = name.parentElement!
    const width = name.scrollWidth
    if (width <= paper.clientWidth * .58) continue
    const size = parseFloat(getComputedStyle(name).fontSize)
    paper.classList.add('wide-name')
    const twoRows = width > paper.clientWidth * 1.11
    const fit = size * paper.clientWidth * (twoRows ? 1.53 : .83) / width
    name.style.fontSize = Math.min(size, fit, paper.clientHeight * (twoRows ? .094 : .124)) + 'px'
  }
}

function arrange(stage: HTMLElement, from: number[], elapsed: number) {
  const { clientWidth: width, clientHeight: height } = stage
  if (!width || !height) return []
  const { w, h, point } = seats(width, height, from.length)
  stage.style.setProperty('--paper-w', w + 'px')
  stage.style.setProperty('--paper-h', h + 'px')
  fitNames(stage)
  const flights: Animation[] = []
  Array.from(stage.children).forEach((node, i) => {
    const card = node as HTMLElement
    const target = point(i)
    const end = pose(target.x, target.y)
    card.style.transform = end
    if (elapsed >= revealAt) return
    const origin = point(from[i])
    const side = from[i] % 2 ? 1 : -1
    const spread = i / (from.length - 1) - .5
    const wave = i * 27
    const fan = spread * w * .63
    const split = side * width * .24
    const arc = side * height * .12
    // Gather, cut the pack in two, cross on separate arcs, then deal out
    // with a small stagger and an overshoot at each player's new seat.
    const frame = (ms: number, transform: string, easing = 'cubic-bezier(.46,.02,.23,1)') =>
      ({ offset: ms / revealAt, transform, easing })
    const start = pose(origin.x, origin.y)
    const flight = card.animate([
      frame(0, start),
      frame(160 + wave, start),
      frame(620 + wave, pose(fan, -arc * .25, spread * 29, .86)),
      frame(1000 + wave, pose(split + fan, arc * .46, -side * 9 + spread * 18, .81)),
      frame(1460 + wave, pose(-split + fan, -arc, side * 9 - spread * 16, .86)),
      frame(1860 + wave, pose(-fan * .55, arc * .22, -spread * 21, .88)),
      frame(2270 + wave, pose(target.x * 1.025, target.y * 1.025, side * 2, 1.01), 'ease-out'),
      frame(revealAt, end),
    ], { duration: revealAt })
    flight.currentTime = elapsed
    flights.push(flight)
  })
  return flights
}

export function SeatShuffle({ room, offset }: { room: RoomView; offset: number }) {
  const stage = useRef<HTMLOListElement>(null)
  const [revealed, setRevealed] = useState(false)
  const { players, shuffleFrom, countdownEndsAt, starterId, round } = room
  const starter = players.find(p => p.id === starterId)
  useLayoutEffect(() => {
    const list = stage.current!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const start = (countdownEndsAt ?? 0) - SEAT_SHUFFLE_MS
    const time = () => Math.max(0, Date.now() + offset - start)
    const from = players.map((player, i) => {
      const old = shuffleFrom?.indexOf(player.id) ?? -1
      return old < 0 ? i : old
    })
    let flights: Animation[] = []
    let timers: number[] = []
    function clear() {
      flights.forEach(a => a.cancel())
      timers.forEach(id => clearTimeout(id))
      timers = []
    }
    function sync() {
      clear()
      const elapsed = reduced.matches || !list.animate ? revealAt : time()
      flights = arrange(list, from, elapsed)
      setRevealed(elapsed >= revealAt)
      if (elapsed >= revealAt) return
      // Schedule only future sounds, and skip missed beats on tab wake.
      const at = (ms: number, play: () => void) => {
        if (ms > elapsed) timers.push(window.setTimeout(() => {
          if (time() - ms < 150) play()
        }, ms - elapsed))
      }
      at(790, () => cue('slide', 0, .64, .92))
      at(1220, () => cue('slide', 0, .7, 1.1))
      at(1880, () => cue('shuffle', 0, .65, 1.25))
      at(2350, () => cue('land', 0, .72))
      at(revealAt, () => cue('turn', 0, .85, 1.14))
      timers.push(window.setTimeout(() => setRevealed(true), revealAt - elapsed))
    }
    sync()
    document.fonts?.ready.then(() => { if (list.isConnected) fitNames(list) })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    observer?.observe(list)
    window.addEventListener('resize', sync)
    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener?.('change', sync)
    return () => {
      clear()
      observer?.disconnect()
      window.removeEventListener('resize', sync)
      document.removeEventListener('visibilitychange', sync)
      reduced.removeEventListener?.('change', sync)
    }
  }, [countdownEndsAt, offset, players, shuffleFrom])

  const title = revealed ? t('New seats', '新しい席順', '新座次') : t('Shuffling seats', '席をシャッフル中', '正在调整座次')
  return <main className="seat-shuffle" data-revealed={revealed}>
    <div className="eyebrow">{t('Round ' + round, '第' + round + '局', '第' + round + '局')}</div>
    <h1>{title}</h1>
    <ol className="shuffle-stage" ref={stage} aria-label={title}>
      {players.map((player, i) => {
        const first = player.id === starterId
        return <li className="shuffle-card" key={player.id} data-seat={i + 1} data-player-id={player.id} data-starter={first}>
          <div className="shuffle-paper">
            {[0, 1].map(side => <span className="shuffle-index" key={side} aria-hidden={!!side}>
              {revealed ? i + 1 : '?'}
              <svg viewBox="-43 -43 86 86" aria-hidden="true"><path fill="currentColor" d={suitPaths[SUITS[i % 4]]}/></svg>
            </span>)}
            <div className="shuffle-avatar"><Avatar avatar={player.avatar} mood={first && revealed ? 'play' : 'idle'}/></div>
            <strong className="shuffle-name"><bdi>{player.name}</bdi></strong>
            {first && revealed && <Crown className="shuffle-crown" aria-hidden="true"/>}
          </div>
        </li>
      })}
    </ol>
    <div className="shuffle-starter" role="status" data-long={!!starter && starter.name.length > 11}>
      {revealed && starter
        ? <span><bdi>{starter.name}</bdi>{t(' goes first', 'さんから開始', ' 先出牌')}</span>
        : <Shuffle aria-hidden="true"/>}
    </div>
  </main>
}
