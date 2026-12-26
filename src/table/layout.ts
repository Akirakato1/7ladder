import { RANKS, SUITS, type Placement } from '../../shared/protocol'

// Each rank covers the top part of the card below. Keep all the upright
// indices at the foot so they survive a full ace-through-king stack.
export const WIDTH = 240
export const HEIGHT = 336
export const STEP = 84
export const SLIDE_MS = 420
export const STAGGER_MS = 95

export function boardLayout(aspect: number, short: boolean) {
  const tileHeight = short ? STEP + 18 : HEIGHT
  const height = tileHeight + 12 * STEP + 48
  const stride = Math.max(WIDTH + 36, Math.min(WIDTH + 394, (aspect * height - WIDTH - 56) / 3))
  const width = stride * 3 + WIDTH + 56
  const columns = SUITS.map((suit, column) => ({
    x: (column - 1.5) * stride,
    lane: RANKS.map((rank, i) => {
      const row = i - 6
      return {
        rank, suit, row, slot: rank + suit,
        // Empty slot labels always sit outside the revealed card edges.
        guide: row * STEP + Math.sign(row) * (tileHeight - STEP) / 2,
      }
    }),
  }))
  return { columns, width, height, tileHeight, short }
}

export type Layout = ReturnType<typeof boardLayout>
export type Tile = Placement & {
  x: number; y: number; row: number; height: number; angle: number
}

// Sample once per placement, independent of the order in which cards arrive
// over the network. A spectator, returning seat and host all see the same stack.
function variation(key: string) {
  let seed = 2166136261
  for (const char of key) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed / 2147483648
  }
}

export function tilesFor(plays: Placement[], layout: Layout, round: number): Tile[] {
  const tiles: Tile[] = []
  for (const play of plays) {
    const column = layout.columns.find(c => c.lane[0].suit === play.slot.slice(-1))
    const slot = column?.lane.find(p => p.slot === play.slot)
    if (!slot || !column) continue
    // The sevens anchor the four columns. Only later plays drift off the grid.
    const random = slot.row === 0 ? () => 0 : variation(round + ':' + play.slot + ':' + play.playerId)
    tiles.push({
      ...play, row: slot.row, height: layout.tileHeight,
      x: column.x + random() * 8,
      y: slot.row * STEP + random() * 1.8,
      angle: random() * (layout.short ? .021 : .033),
    })
  }
  // The painter's order in 2D matches the physical rank layers in WebGL.
  return tiles.sort((a, b) => a.row - b.row)
}

export interface Position {
  x: number; y: number; z: number; angle: number
}

export function position(tile: Tile, boardHeight: number, progress: number): Position {
  const side = tile.row === 0 ? 0 : Math.sign(tile.x)
  const slide = (1 - progress) ** 2
  const edge = -(boardHeight + tile.height) / 2 - 24
  // The sevens slide straight up to the guide plane at z=0. Other cards
  // approach from a slight angle and turn gently as they slow.
  return {
    x: tile.x - side * slide * 114,
    y: tile.y + slide * (edge - tile.y),
    z: tile.row * 2.25,
    angle: tile.angle + side * .13 * slide * Math.cos(progress * Math.PI),
  }
}
