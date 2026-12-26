import test from 'node:test'
import assert from 'node:assert/strict'
import { JOKER, RANKS, SUITS } from '../shared/protocol'
import { WIDTH, boardLayout, position, tilesFor, type Tile } from '../src/table/layout'

const stack = SUITS.flatMap(suit =>
  ['7', '8', '6', '5', '9', '4', '10', '3', 'J', '2', 'Q', 'A', 'K'].map(rank => ({
    card: rank + suit === '6C' ? JOKER : rank + suit,
    slot: rank + suit,
    playerId: 'Alice',
  })),
)

test('laying a smaller card inserts it beneath the stack in both renderers', () => {
  const layout = boardLayout(896 / 590, false)
  const tiles = tilesFor(stack, layout, 1)
  assert.equal(tiles.length, 52)
  assert.deepEqual(tiles.filter(t => t.row === 0).map(t => t.slot), ['7S', '7H', '7C', '7D'])
  const clubs = tiles.filter(t => t.slot.endsWith('C'))
  assert.deepEqual(clubs.map(t => t.slot), RANKS.map(rank => rank + 'C'))
  assert.equal(clubs[5].card, JOKER)
  for (const t of [0, .25, .5, .75, 1]) {
    const layers = clubs.map(tile => position(tile, layout.height, t))
    assert.ok(layers.every((p, i) => !i || p.z > layers[i - 1].z))
  }
  const seven = clubs[6]
  const before = position(seven, layout.height, 0)
  const after = position(seven, layout.height, 1)
  assert.ok(before.y < -layout.height / 2)
  assert.ok(Math.abs(before.angle - after.angle) < .15)
  assert.equal(after.angle, seven.angle)
  assert.equal(after.y, seven.y)
  assert.equal(after.x, seven.x)
})

test('all four sevens slide straight along their lanes and settle exactly on the center line', () => {
  for (const layout of [boardLayout(16 / 9, false), boardLayout(330 / 200, true)]) {
    for (const round of [1, 2]) {
      const opening = SUITS.map(suit => ({ slot: '7' + suit, card: '7' + suit, playerId: suit }))
      const sevens = tilesFor(opening, layout, round)
      assert.equal(sevens.length, 4)
      for (const [i, seven] of sevens.entries()) {
        for (const progress of [0, .25, .5, .75, 1]) {
          const pose = position(seven, layout.height, progress)
          assert.equal(pose.x, layout.columns[i].x)
          assert.equal(pose.z, 0)
          assert.equal(pose.angle, 0)
          if (progress === 1) assert.equal(pose.y, 0)
        }
      }
    }
  }
})

test('later placements keep their natural offsets and spin, stable across viewers', () => {
  const layout = boardLayout(16 / 9, false)
  const tiles = tilesFor(stack, layout, 1)
  for (const play of stack.filter(p => p.slot === '6S' || p.slot === '8S')) {
    const tile = tiles.find(t => t.slot === play.slot)!
    assert.deepEqual(tilesFor([play], layout, 1)[0], tile)
    assert.notEqual(tile.x, layout.columns[0].x)
    assert.notEqual(tile.angle, 0)
    assert.notEqual(position(tile, layout.height, .25).angle, tile.angle)
    assert.notEqual(tilesFor([play], layout, 2)[0].angle, tile.angle)
  }
})

function lowerEdge(tile: Tile, x: number) {
  return tile.y + Math.tan(tile.angle) * (x - tile.x) - tile.height / (2 * Math.cos(tile.angle))
}

test('slight offsets never clip a card or hide its visible bottom index', () => {
  for (const [w, h] of [[896, 590], [335, 320], [245, 460], [330, 200]]) {
    const layout = boardLayout(w / h, h < 246)
    for (let round = 1; round <= 30; round++) {
      const cards = tilesFor(stack, layout, round)
      for (const card of cards) {
        const tilt = Math.abs(card.angle)
        assert.ok(Math.abs(card.x) + (WIDTH + tilt * card.height) / 2 < layout.width / 2)
        assert.ok(Math.abs(card.y) + (card.height + tilt * WIDTH) / 2 < layout.height / 2)
        const next = cards.find(t => t.slot.at(-1) === card.slot.at(-1) && t.row === card.row + 1)
        if (!next) continue
        for (const x of [card.x - 106, card.x + 106]) {
          assert.ok(lowerEdge(next, x) - lowerEdge(card, x) > 72)
        }
      }
    }
  }
})
