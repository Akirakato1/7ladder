import { JOKER, SUITS } from '../../shared/protocol'
import { drawCardFace, drawRank } from './cardFace'
import { HEIGHT, SLIDE_MS, STEP, WIDTH, position, type Layout, type Tile } from './layout'

type Context = CanvasRenderingContext2D
type Print = Pick<Tile, 'card' | 'slot' | 'height'>

// TVs often expose WebGL despite struggling with a full-screen 3D canvas.
export function preferLayers() {
  return /smart[ -]?tv|tizen|web[o0]s|netcast|hbbtv|googletv|android.+\btv\b|bravia|fire[ -]?tv|\baft\w+|viera|vidaa|vizio|roku|appletv/i.test(navigator.userAgent)
    || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
}

// Never rely on OS fonts for suit shapes, particularly on phones where
// a Unicode suit can resolve to a colored emoji.
export const suitPaths: Record<string, string> = {
  S: 'M0-41 C-7-30-38-11-38 8 C-38 27-15 33-3 16 Q-5 32-17 39 H17 Q5 32 3 16 C15 33 38 27 38 8 C38-11 7-30 0-41Z',
  H: 'M0 39 C-6 28-38 9-38-12 C-38-35-12-43 0-24 C12-43 38-35 38-12 C38 9 6 28 0 39Z',
  C: 'M0-40 C-20-40-27-20-14-6 C-39-12-49 18-27 27 Q-12 32-3 15 Q-6 32-16 39 H16 Q6 32 3 15 Q12 32 27 27 C49 18 39-12 14-6 C27-20 20-40 0-40Z',
  D: 'M0-41 Q14-19 34 0 Q14 19 0 41 Q-14 19-34 0 Q-14-19 0-41Z',
}

function contour(ctx: Context, height: number, inset: number, radius: number) {
  const r = WIDTH - inset, b = height - inset
  ctx.beginPath()
  ctx.moveTo(inset + radius, inset)
  ctx.arcTo(r, inset, r, b, radius)
  ctx.arcTo(r, b, inset, b, radius)
  ctx.arcTo(inset, b, inset, inset, radius)
  ctx.arcTo(inset, inset, r, inset, radius)
  ctx.closePath()
}

/** Shared print asset for the textured mesh and the low power renderer. */
export function tileFace({ card, slot, height }: Print) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const joker = card === JOKER
  const rank = slot.slice(0, -1)
  const suit = slot.slice(-1)
  const ink = suit === 'H' || suit === 'D' ? '#bf2035' : '#14222b'
  const gold = joker ? '#ac7027' : '#c8a364'
  const stock = ctx.createLinearGradient(0, 0, WIDTH, height)
  stock.addColorStop(0, joker ? '#fff3b9' : '#fffdf6')
  stock.addColorStop(.5, joker ? '#ffdd81' : '#fff9ec')
  stock.addColorStop(1, joker ? '#f4bc49' : '#f1e3c8')
  ctx.fillStyle = stock
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.strokeStyle = gold
  ctx.lineWidth = 1.9
  contour(ctx, height, 6, 10)
  ctx.stroke()
  const pip = new Path2D(suitPaths[suit])
  function drawPip(x: number, y: number, scale: number) {
    ctx.save()
    ctx.fillStyle = ink
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.fill(pip)
    ctx.restore()
  }
  const indexY = height - STEP / 2
  ctx.textAlign = 'center'
  ctx.fillStyle = ink
  ctx.font = 'bold 74px "Times New Roman", Georgia, serif'
  drawRank(ctx, rank, joker ? 66 : 86, indexY, 81, 50)
  drawPip(joker ? 137 : 162, indexY, .61)

  if (joker) {
    // The star and gold stock are visible after the follow-up card lands.
    ctx.save()
    ctx.translate(200, indexY)
    ctx.fillStyle = '#77420c'
    ctx.fill(new Path2D('M0-26 7-8 26-8 11 4 16 23 0 12-16 23-11 4-26-8-7-8Z'))
    ctx.restore()
  }
  if (height === HEIGHT) {
    // Keep the deck's full pip / court art and the traditional top corner.
    // The bottom index stays right-side up, even when the art is covered.
    const art = drawCardFace(card, 320)
    if (!joker) {
      ctx.font = 'bold 36px "Times New Roman", Georgia, serif'
      ctx.fillStyle = ink
      drawRank(ctx, rank, 30, 32, 34, 25)
      drawPip(30, 68, .32)
    }
    ctx.drawImage(art, 59, 40, 202, 368, 57, 18, 126, 224)
    ctx.fillStyle = gold
    ctx.fillRect(30, HEIGHT - STEP, 180, 1.5)
  }
  return canvas
}

// Bake the outline and shadow once. During a slide the fallback only has to
// position and composite bitmaps, even when the whole deck is on the table.
function flatLayer(tile: Print) {
  const layer = document.createElement('canvas')
  layer.width = WIDTH + 48
  layer.height = tile.height + 48
  const ctx = layer.getContext('2d')!
  ctx.translate(24, 24)
  contour(ctx, tile.height, 0, 13)
  ctx.shadowColor = '#03110d8a'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 4
  ctx.fillStyle = '#bc9e6e'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.clip()
  ctx.drawImage(tileFace(tile), 0, 0)
  return layer
}

// Draw the four public opening prints while people are getting ready. A
// cold graphics context can take a large fraction of a slide to start up.
const sevens = new Map<string, HTMLCanvasElement>()
export function warmSevens() {
  const missing = SUITS.map(suit => '7' + suit).filter(card => !sevens.has(card))
  let frame: number
  function prepare() {
    const card = missing.shift()
    if (!card) return
    sevens.set(card, flatLayer({card, slot: card, height: HEIGHT}))
    if (missing.length) frame = requestAnimationFrame(prepare)
  }
  frame = requestAnimationFrame(prepare)
  return () => cancelAnimationFrame(frame)
}

// Leave settled cards untouched. Only an arriving card needs a transform
// animation, which the compositor can run independently of the game UI.
const boards = new WeakMap<HTMLDivElement, Map<string, HTMLCanvasElement>>()

export function prepareFlat(board: HTMLDivElement, tiles: Tile[], layout: Layout) {
  const previous = boards.get(board)
  const current = new Map<string, HTMLCanvasElement>()
  const pending: ((arrivals: number[], now: number) => void)[] = []
  tiles.forEach((tile, i) => {
    const key = tile.slot + ':' + tile.card + ':' + tile.height
    const cached = tile.height === HEIGHT ? sevens.get(tile.card) : undefined
    const layer = previous?.get(key) ?? cached ?? flatLayer(tile)
    if (cached) sevens.delete(tile.card)
    current.set(key, layer)
    const before = board.children.item(i)
    if (before !== layer) board.insertBefore(layer, before)
    if (layer.dataset.layout === String(layout.width)) return
    layer.dataset.layout = String(layout.width)
    layer.dataset.tile = tile.slot
    const transform = (progress: number) => {
      const {x, y, angle} = position(tile, layout.height, progress)
      return `translate(${100 * x / layer.width - 50}%,${-100 * y / layer.height - 50}%) rotate(${-angle}rad)`
    }
    Object.assign(layer.style, {
      position: 'absolute', top: '50%', left: '50%',
      width: (100 * layer.width / layout.width) + '%',
      height: (100 * layer.height / layout.height) + '%',
      transform: transform(1),
    })
    for (const animation of layer.getAnimations?.() ?? []) animation.cancel()
    pending.push((arrivals, now) => {
      const delay = arrivals[i] - now
      if (delay <= -SLIDE_MS || !layer.animate) return
      // Sample the same easing and slight spin as the 3D renderer.
      const frames = Array.from({length: 17}, (_, n) => ({ transform: transform(n / 16) }))
      layer.animate(frames, { duration: SLIDE_MS, delay, fill: 'backwards' })
    })
  })
  previous?.forEach((layer, key) => { if (!current.has(key)) layer.remove() })
  boards.set(board, current)
  return (arrivals: number[], now: number) => pending.forEach(start => start(arrivals, now))
}
