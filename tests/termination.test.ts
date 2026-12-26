import assert from 'node:assert/strict'
import test from 'node:test'
import { actions, deal, move, submitAllSevens, type Deal } from '../server/rules'
import { JOKER, RANKS, SUITS, type GameMode } from '../shared/protocol'

// Rebuild each former loop from a full deal, without editing hands or piles.
function lane(ranks: string, suit: string) {
  return [...ranks].map(r => [(r === 'T' ? '10' : r) + suit])
}

function playToPosition(order: string[], hands: string[][], plays: string[][], mode: GameMode) {
  plays.forEach((cards, i) => hands[i % 3].push(...cards))
  assert.deepEqual(hands.map(h => h.length), [18, 18, 17])
  const deck = Array.from({length:53}, (_,i) => hands[i%3][Math.floor(i/3)])
  assert.deepEqual(deck.slice().sort(), [...SUITS.flatMap(s => RANKS.map(r => r+s)), JOKER].sort())
  const game = deal(order, deck)
  for (const id of order) submitAllSevens(game, id)
  plays.forEach((cards, i) => move(game, order[i%3], {type:'play', cards, step:game.step, round:1}, mode))
  assert.equal(game.turnId, order[plays.length % order.length])
  assert.equal(game.bomb, '6H')
  return game
}

// Explore every legal play, request and gift from these small endgames.
// Check for cycles along each path, caching all successfully explored branches.
function verifyAllEndings(start: Deal, mode: GameMode) {
  const completed = new Set<string>()
  const visiting = new Set<string>()
  function branch(game: Deal): Deal {
    // Placements are immutable. Copy their array without re-cloning the board.
    const { plays, ...state } = game
    return { ...structuredClone(state), plays: plays.slice() }
  }
  function visit(game: Deal) {
    if (!game.turnId) {
      assert.equal(game.places.length, game.order.length)
      return
    }
    // The joker is already down. The remaining hands determine the open slots.
    // Only card ownership, the turn and the bluff cooldowns affect future moves.
    const hands = game.order.map(id => [...game.hands[id]].sort())
    const key = JSON.stringify([hands, game.turnId, [...game.bluffLocks].sort()])
    if (completed.has(key)) return
    assert.ok(!visiting.has(key), 'A legal sequence returned to an earlier position')
    visiting.add(key)
    const id = game.turnId
    const { moves, canAsk } = actions(game, id, mode)
    assert.ok(moves.length || canAsk, 'A player must always have an action')
    for (const cards of moves) {
      const next = branch(game)
      move(next, id, { type: 'play', cards, step: game.step, round: 1 }, mode)
      visit(next)
    }
    if (canAsk) {
      const pending = branch(game)
      move(pending, id, { type: 'ask', step: game.step, round: 1 }, mode)
      const giver = pending.request!.giverId
      const gifts = actions(pending, giver, mode).moves
      assert.ok(gifts.length, 'A giver must always have a choice')
      for (const [card] of gifts) {
        const next = branch(pending)
        move(next, giver, { type: 'give', card, step: pending.step, round: 1 }, mode)
        assert.equal(next.request, null)
        if (next.hands[giver].length) assert.equal(next.turnId, giver)
        visit(next)
      }
    }
    visiting.delete(key)
    completed.add(key)
  }
  visit(start)
}

for (const mode of ['honest','bluff'] as const) {
  test(mode + ' protects the only playable single while allowing a returned ace to be given again', () => {
    const game = playToPosition(['B','C','A'], [['6S','3S','2S','AS'], ['7S','7H','7C'], ['7D','6H','5S','4S']], [
      ['8H'], [JOKER, '5H'], ...lane('432A9TJQK','H'),
      ...lane('65432A89TJQK','C'), ...lane('65432A89TJQK','D'), ...lane('89TJQK','S'),
    ], mode)
    function play(card: string) {
      move(game, game.turnId!, { type: 'play', cards: [card], step: game.step, round: 1 }, mode)
    }
    function ask() {
      assert.deepEqual(actions(game, game.turnId!, mode).moves, [])
      move(game, game.turnId!, { type: 'ask', step: game.step, round: 1 }, mode)
    }
    function give(card: string) {
      move(game, game.request!.giverId, { type: 'give', card, step: game.step, round: 1 }, mode)
    }
    assert.deepEqual(game.places, ['C'])
    ask()
    assert.throws(() => give('6S'), /only playable single/)
    give('AS')
    play('6S')
    play('5S')
    ask()
    give('AS') // A returns the ace to B.
    play('4S')
    play('3S')
    assert.deepEqual(game.hands, { A: ['6H'], B: ['2S','AS'], C: [] })
    ask()
    assert.deepEqual(game.request, { askerId: 'A', giverId: 'B' })
    assert.deepEqual(actions(game, 'B', mode).moves, [['AS']])
    assert.throws(() => give('2S'), /only playable single/)
    give('AS')
    assert.deepEqual(game.hands.A, ['6H', 'AS'])
    assert.equal(game.turnId, 'B')
    play('2S')
    assert.deepEqual(game.places, ['C', 'B', 'A'])
  })

  test(mode + ' ends even when two players could previously trade the only playable card', () => {
    const game = playToPosition(['B','C','A'], [['7H','6H','3S'], ['7S','7C'], ['7D','AS','2S']], [
      ['8H'], [JOKER, '5H'], ...lane('432A9TJQK','H'),
      ...lane('65432A89TJQK','C'), ...lane('65432A89TJQK','D'), ...lane('89TJQK654','S'),
    ], mode)
    assert.deepEqual(game.places, ['C'])
    assert.deepEqual(game.hands, {A:['AS','2S'], B:['6H','3S'], C:[]})
    verifyAllEndings(game, mode)
  })

  for (const twoPlayable of [false, true]) {
    const description = twoPlayable ? 'two playable cards' : 'one playable card'
    test(mode + ' ends even when three players could previously alternate gifts with ' + description, () => {
      const first = twoPlayable ? '4S' : '5S'
      const other = twoPlayable ? 'AC' : '3S'
      const third = twoPlayable ? '3S' : '4S'
      const hands = [['7S','AS','2S'], ['7H','7C','6H',first], ['7D',third,other]]
      const game = playToPosition(['A','B','C'], hands, [
        [JOKER,'5H'], ...lane('432A89TJQK','H'), ...lane(twoPlayable ? '6543289TJQK' : '65432A89TJQK','C'),
        ...lane('65432A89TJQK','D'), ...lane(twoPlayable ? '6589TJQK' : '689TJQK','S'),
      ], mode)
      assert.deepEqual(game.hands, {A:['AS','2S'], B:['6H',first], C:[third,other]})
      verifyAllEndings(game, mode)
    })
  }
}
