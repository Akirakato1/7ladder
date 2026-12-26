import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowDownUp, Bomb, HandHelping, Lock } from 'lucide-react'
import { JOKER, RANKS, SUITS } from '../shared/protocol'
import type { RoomProps } from './Room'
import { drawCardFace } from './table/cardFace'
import { cardLabel, t } from './i18n'
import { cue } from './sound'
import { Avatar } from './Avatar'
import './hand.css'

const rankOrder: readonly string[] = RANKS
const suitOrder: readonly string[] = SUITS

function compare(a: string, b: string) {
  if (a === JOKER || b === JOKER) return Number(a === JOKER) - Number(b === JOKER)
  const rank = rankOrder.indexOf(a.slice(0, -1)) - rankOrder.indexOf(b.slice(0, -1))
  const suit = suitOrder.indexOf(a.slice(-1)) - suitOrder.indexOf(b.slice(-1))
  return suit || rank
}

// Each button occupies the exposed part of its card. Its illustration extends
// under the next one, so tapping the visible index always picks the right card.
function layout(count: number, width: number, available: number, fullWidth: boolean) {
  const rows = Math.max(1, Math.ceil(count / Math.max(9, Math.floor((width - 35) / 30))))
  const columns = Math.ceil(count / rows)
  const preferred = available ? Math.min(fullWidth ? 174 : 106, available / (1.4 + (rows - 1) * .89))
    : Math.min(fullWidth ? 175 : 124, Math.max(rows > 2 ? 64 : 76, width * .14))
  const w = Math.max(24, Math.floor(Math.min(preferred, width / (1 + .4 * (columns - 1)))))
  const h = Math.round(1.4 * w)
  const stepX = Math.min(w + 6, (width - w) / Math.max(1, columns - 1))
  // Keep the complete rank, suit and bomb badge exposed on all rows.
  const stepY = Math.min(h + 6, Math.max(.89 * w, ((available || 192) - h) / Math.max(1, rows - 1)))
  const slots = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const length = Math.min(count - row * columns, columns)
    const col = index % columns
    return {
      left: (width - w - (length - 1) * stepX) / 2 + col * stepX,
      top: row * stepY,
      width: col === length - 1 ? w : Math.min(w, stepX),
      height: row === rows - 1 ? h : Math.min(h, stepY),
    }
  })
  return { slots, w, h, compact: w < 110 || stepX < w, height: h + stepY * (rows - 1) }
}

const Face = memo(function Face({ card, width, compact, stacked }: {
  card: string; width: number; compact: boolean; stacked: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const face = drawCardFace(card, Math.round(width * Math.min(3, devicePixelRatio || 1)), compact, stacked)
    node.width = face.width
    node.height = face.height
    node.getContext('2d')?.drawImage(face, 0, 0)
  }, [card, width, compact, stacked])
  return <canvas ref={ref} />
})

interface Drag {
  id: number
  sideways: boolean
  x: number
  y: number
  start: number
  index: number
  step: number
  moving: boolean
  target?: HTMLElement
}

// In portrait lock CSS turns the entire player screen clockwise. Pointer
// events and DOMRects still use viewport axes, unlike our card slots.
function sideways(node: HTMLElement) {
  return getComputedStyle(node).getPropertyValue('--sideways').trim() === '1'
}

function localRect(node: Element, rotated: boolean) {
  const r = node.getBoundingClientRect()
  return rotated ? { left: r.top, top: -r.right, width: r.height, height: r.width } : r
}

// The server can acknowledge a play before a frame has elapsed. Keep a
// temporary copy of just that player's moving card until it leaves the hand.
function sendOff(rack: HTMLElement, cards: string[], giving: boolean) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const surface = rack.closest<HTMLElement>('.player-game')!
  const rotated = sideways(rack)
  const origin = localRect(surface, rotated)
  for (const [i, card] of cards.entries()) {
    const paper = rack.querySelector<HTMLCanvasElement>('[data-card="' + card + '"] canvas')
    if (!paper?.animate) continue
    const { left, top, width, height } = localRect(paper, rotated)
    const ghost = paper.cloneNode() as HTMLCanvasElement
    ghost.getContext('2d')?.drawImage(paper, 0, 0)
    Object.assign(ghost.style, { position: 'absolute', left: left - origin.left + 'px', top: top - origin.top + 'px',
      width: width + 'px', height: height + 'px', borderRadius: '6% / 4%', pointerEvents: 'none', zIndex: 5 })
    surface.appendChild(ghost)
    const animation = ghost.animate([
      { transform: 'translate(0,0)', opacity: 1 },
      { transform: giving ? 'translate(110%,-32%) rotate(9deg)' : 'translate(4%,-110%) rotate(5deg)', opacity: 0 },
    ], { duration: 240, delay: i * 50, easing: 'ease-out', fill: 'both' })
    animation.onfinish = animation.oncancel = () => ghost.remove()
  }
}

export default function Hand({ room, send, fullWidth }: RoomProps & { fullWidth: boolean }) {
  const me = room.me!
  const { round, step, request, phase } = room
  const key = '7ladder:order:' + room.code
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
      if (saved.round === round && saved.seat === me.id && Array.isArray(saved.cards)) return saved.cards
    } catch { /* A disabled storage area only disables sort persistence. */ }
    return me.hand
  })
  const cards = [...new Set([...order, ...me.hand])].filter(c => me.hand.includes(c))
  const [picked, pick] = useState<string[]>([])
  const rack = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [{ width, height }, setSize] = useState({ width: 330, height: 0 })
  const giving = request?.giverId === me.id
  const waiting = request?.askerId === me.id
  // Only the giver receives legal gifts. The server omits the sole
  // playable single unless it's the last card in the hand.
  const keepCard = giving && !room.paused ? cards.find(card => !match([card])) : undefined
  const partner = request && !room.paused && (giving || waiting)
    ? room.players.find(p => p.id === (giving ? request.askerId : request.giverId))
    : undefined
  const playing = phase === 'playing' && !request && room.turnId === me.id
  const canAsk = me.canAsk && playing && !room.paused
  const bluffLocked = me.bluffLocked && playing && !room.paused
  const askLabel = t('Ask for card', 'カードをもらう', '要牌')
  const askNote = bluffLocked ? t('Bluffed last turn', '前の番にブラフ', '上回合已唬牌')
    : canAsk && me.moves.length ? t('Bluff', 'ブラフ', '唬牌') : null
  const grid = layout(cards.length, width, height, fullWidth)
  const selectedMove = match(picked)

  useEffect(() => {
    // A fast drag can otherwise start the browser's fling gesture, which
    // swallows the next tap on a control such as Show board.
    const node = rack.current!
    const stopFling = (event: TouchEvent) => {
      if (drag.current && event.cancelable) event.preventDefault()
    }
    node.addEventListener('touchmove', stopFling, { passive: false })
    return () => node.removeEventListener('touchmove', stopFling)
  }, [])

  useLayoutEffect(() => {
    // On a sideways phone the grid assigns the remaining space to this
    // wrapper. Elsewhere it uses display: contents and cards size by width.
    const space = rack.current!.parentElement!
    const resize = () => {
      const width = rack.current?.clientWidth
      const height = space.clientHeight
      // A rotation or a board toggle can briefly collapse a grid track to
      // a few pixels. Keep the last usable dimensions during that frame.
      if (width && width >= 100 && (height === 0 || height >= 40)) {
        setSize(prev => width === prev.width && height === prev.height ? prev : { width, height })
      }
    }
    resize()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(rack.current!)
    observer?.observe(space)
    window.addEventListener('resize', resize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ seat: me.id, round, cards }))
    } catch { /* The current tab can still reorder cards. */ }
  }, [key, me.id, round, order, me.hand])

  // A selected play can never become a gift when a request arrives.
  useLayoutEffect(() => { pick([]) }, [phase, playing, giving, room.paused])
  useEffect(() => {
    const clear = (quiet = false) => {
      if (picked.length) {
        if (!quiet) cue('cancel')
        pick([])
      }
    }
    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target as Element
      if (!rack.current?.contains(target) || target === rack.current) clear(!!target.closest('button, a'))
    }
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') clear() }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', cancel)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', cancel)
    }
  }, [picked])

  function match(selection: string[]) {
    return me.moves.find(move => move.length === selection.length && move.every(card => selection.includes(card)))
  }

  function activate(card: string, flick: boolean) {
    // All submission gestures meet here. Leave drag and arrow reordering
    // available even while this card cannot be selected as a gift.
    if (card === keepCard) {
      cue('cancel')
      pick([])
      return
    }
    const focused = picked.includes(card)
    let selection = focused ? picked : [card]
    if (!focused && playing && !room.paused && picked.length && (picked.includes(JOKER) || card === JOKER)) {
      selection = [JOKER, card === JOKER ? picked[0] : card]
    }
    const move = match(selection)
    if (room.paused || (!flick && !focused) || !move) {
      cue(focused ? 'cancel' : 'select')
      pick(selection)
      return
    }
    cue('flick')
    if (rack.current) sendOff(rack.current, move, giving)
    if (giving) send({ type: 'give', card, step, round })
    else if (phase === 'sevens') send({ type: 'seven', card, round })
    else if (playing) send({ type: 'play', cards: move, step, round })
    pick([])
  }

  function hint() {
    if (room.paused) return t('Drag to arrange your hand while paused.', '一時停止中もドラッグで手札を並べ替えられます。', '暂停时也可以拖动手牌调整顺序。')
    if (!giving && picked.includes(room.bomb ?? '')) return t('Bomb · Give this card away when asked.', '爆弾 · カードを頼まれたら渡しましょう。', '炸弹 · 有人向你要牌时，把这张牌给对方。')
    if (selectedMove) {
      return selectedMove.length === 2
        ? t('Tap either card again to play the pair.', 'どちらかをもう一度タップで2枚一緒に出せます。', '再点其中一张，两张一起出。')
        : t('Tap again or flick up to play.', 'もう一度タップか上にフリックで出せます。', '再点一下或上滑出牌。')
    }
    if (phase === 'sevens' && me.moves.length) {
      return picked.length
        ? t('Place only 7s to start.', '最初に出せるのは7だけです。', '开局只能出7。')
        : t('Tap each 7 twice or flick it up.', '7を1枚ずつ、2回タップか上にフリックで出しましょう。', '点两下或上滑，逐张打出手中的7。')
    }
    if (!playing) return t('Drag cards to arrange your hand.', 'ドラッグで手札を並べ替えられます。', '拖动手牌调整顺序。')
    if (picked.length === 2) return t('The Joker must bridge exactly one gap.', 'ジョーカーで埋められるのは1マスだけです。', '王牌只能填补一个空位。')
    if (picked[0] === JOKER) return t('Choose a card to follow the Joker.', 'ジョーカーの隣に出すカードを選んでください。', '请选择紧接在王牌后面的一张牌。')
    if (picked.length && me.moves.some(move => move.includes(picked[0]))) return t('Pair this card with the Joker.', 'このカードはジョーカーと一緒に出せます。', '这张牌可以和王牌一起出。')
    if (picked.length) return t('This card doesn’t connect.', 'このカードはつながりません。', '这张牌接不上。')
    if (bluffLocked) return t('Play a card.', 'カードを出しましょう。', '请出牌。')
    return t('Flick up or tap twice to play. Drag to arrange.', '上にフリックか2回タップで出す。ドラッグで並べ替え。', '上滑或点两下出牌，拖动手牌调整顺序。')
  }

  function move(card: string, to: number) {
    cue('reorder')
    const list = cards.filter(c => c !== card)
    list.splice(Math.max(0, Math.min(to, list.length)), 0, card)
    setOrder(list)
  }

  function sort() {
    cue('shuffle')
    setOrder([...cards].sort(compare))
  }

  function start(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const rotated = sideways(e.currentTarget)
    drag.current = {
      id: e.pointerId, index, step, sideways: rotated, start: e.timeStamp, moving: false,
      x: rotated ? e.clientY : e.clientX, y: rotated ? -e.clientX : e.clientY,
    }
  }

  function track(e: PointerEvent<HTMLButtonElement>) {
    const data = drag.current
    if (!data || data.id !== e.pointerId) return
    const px = data.sideways ? e.clientY : e.clientX
    const py = data.sideways ? -e.clientX : e.clientY
    const dx = px - data.x
    const dy = py - data.y
    if (!data.moving && Math.hypot(dx, dy) < 7) return
    // A quick upward gesture gets its own flick on release. Keep the soft
    // drag sound for deliberate rearrangement and horizontal movement.
    if (!data.moving && (Math.abs(dx) >= Math.abs(dy) || dy > 0)) cue('slide', 0, .45)
    data.moving = true
    const el = e.currentTarget
    const bounds = localRect(rack.current!, data.sideways)
    el.style.setProperty('--dx', dx + 'px')
    el.style.setProperty('--dy', dy + 'px')
    // A quick upward stroke submits from any row. A slower drag can move
    // cards between rows, or release above the whole rack to submit.
    const above = py < bounds.top - 10
    const flick = -dy > Math.max(34, Math.abs(dx) * 1.45) && (above || -dy > .36 * (e.timeStamp - data.start))
    el.dataset.drag = flick ? 'flick' : 'move'
    data.target?.removeAttribute('data-drop')
    if (flick) return 'flick'
    // The last card in a row exposes its full face, so its center can be
    // more than half a slot farther right than a neighboring card's.
    const x = px - bounds.left
    const y = py - bounds.top
    const distance = grid.slots.map(slot => Math.hypot(
      Math.max(slot.left - x, x - slot.left - slot.width, 0),
      Math.max(slot.top - y, y - slot.top - slot.height, 0),
    ))
    const target = distance.indexOf(Math.min(...distance))
    data.target = rack.current!.children[target] as HTMLElement
    if (target !== data.index) data.target.dataset.drop = target < data.index ? 'before' : 'after'
    return target
  }

  function drop(e: PointerEvent<HTMLButtonElement>, card: string) {
    const data = drag.current
    if (!data || data.id !== e.pointerId) return
    const target = e.type === 'pointerup' ? track(e) : undefined
    drag.current = null
    data.target?.removeAttribute('data-drop')
    const el = e.currentTarget
    el.removeAttribute('data-drag')
    el.style.removeProperty('--dx')
    el.style.removeProperty('--dy')
    if (e.type !== 'pointerup') return
    if (typeof target === 'number') {
      if (target !== data.index) move(card, target)
    } else if (data.step === step || phase === 'sevens') {
      // A browser may suppress the click after a fast touch gesture. Handle
      // both strokes and taps here, and reserve click for keyboard/AT input.
      activate(card, target === 'flick')
    }
  }

  const handLabel = t('Your hand', '手札', '手牌')
  return <section className="private-hand" aria-label={handLabel}>
    <div className="hand-tools">
      <strong>{handLabel} <span>· {cards.length}</span></strong>
      <div className="hand-sort">
        <button onClick={sort}><ArrowDownUp size={15} aria-hidden="true"/>{t('Sort', '整理', '排序')}</button>
      </div>
    </div>
    <div className="hand-space">
      <div ref={rack} className="hand-rack" style={{ height: grid.height, '--hand-inset': (grid.slots[0]?.left ?? 0) + 'px' } as React.CSSProperties}>
        {cards.map((card, i) => {
          const bomb = room.bomb === card
          const keep = card === keepCard
          const label = cardLabel(card) + (bomb ? t(' · bomb', ' · 爆弾', ' · 炸弹') : '')
            + (keep ? t(' · locked', ' · ロック中', ' · 已锁定') : '')
          return <button key={card} className="hand-card" data-card={card} aria-pressed={picked.includes(card)}
            data-keep={keep || undefined} aria-describedby={keep ? 'keep-note' : undefined}
            style={grid.slots[i]} aria-label={label} title={label} onPointerDown={e => start(e, i)}
            onPointerMove={track} onPointerUp={e => drop(e, card)} onPointerCancel={e => drop(e, card)}
            onLostPointerCapture={e => drop(e, card)}
            onKeyDown={e => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                move(card, i + (e.key === 'ArrowLeft' ? -1 : 1))
              }
            }}
            onClick={e => { if (!e.detail) activate(card, false) }}>
            <span className={'hand-paper' + (bomb ? ' bomb' : '')} style={{ width: grid.w, height: grid.h }}>
              <Face card={card} width={grid.w} compact={grid.compact} stacked={grid.slots[i].width < grid.w * .81}/>
              {bomb && <Bomb aria-hidden="true" />}
            </span>
            {keep && <Lock className="gift-lock" size={34} aria-hidden="true"/>}
          </button>
        })}
      </div>
    </div>
    <div className="hand-feedback" aria-live="polite" aria-atomic="true">
      {partner ? <div className="exchange-hint">
        <span className="exchange-avatar"><Avatar avatar={partner.avatar} mood={giving ? 'ask' : 'give'}/></span>
        <span className="exchange-name"><bdi>{partner.name}</bdi>{giving
          ? t(' needs a card', 'さんに渡します', ' 正在等你给牌')
          : t(' is choosing a card', 'さんが選んでいます', ' 正在选牌')}</span>
        {giving ? <strong>{selectedMove
          ? t('Tap again or flick up to give', 'もう一度タップか上にフリックで渡す', '再点一下或上滑送出')
          : t('Tap twice or flick up to give', '2回タップか上にフリックで渡す', '点两下或上滑送出')}</strong>
          : <span className="waiting-dots" aria-hidden="true"><i/><i/><i/></span>}
      </div> : <>
        {(!canAsk || askNote) && <span className={askNote ? 'play-hint' : undefined}>{hint()}</span>}
        {(canAsk || bluffLocked) && <button className={askNote ? 'secondary ask-option' : 'primary'}
          disabled={bluffLocked} aria-label={askLabel} aria-describedby={askNote ? 'ask-note' : undefined}
          onClick={() => { cue('request'); send({ type: 'ask', round, step }) }}>
          {bluffLocked ? <Lock aria-hidden="true"/> : <HandHelping aria-hidden="true"/>}
          <span>{askLabel}{askNote && <small id="ask-note">{askNote}</small>}</span>
        </button>}
      </>}
      {keepCard && <span className="keep-note" id="keep-note"><Lock aria-hidden="true"/>
        {t('Keep the only card you can play on its own.', '1枚で出せる唯一の札は残します。', '唯一能单出的牌必须保留。')}
      </span>}
    </div>
  </section>
}
