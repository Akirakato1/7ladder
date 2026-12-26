import test from 'node:test'
import assert from 'node:assert/strict'
import { actions, deal, move, shuffledDeck, submitAllSevens, submitSeven, type Deal } from '../server/rules'
import { JOKER, SUITS, MAX_SEATS, MIN_SEATS, type GameMode } from '../shared/protocol'

function table(a: string[], b: string[], c: string[]) {
  const game = deal(['a', 'b', 'c'], [])
  game.hands = { a: [...a, '7H', '7S'], b: [...b, '7D'], c: [...c, '7C'] }
  for (const id of game.order) submitAllSevens(game, id)
  return game
}

const play = (game: Deal, id: string, ...cards: string[]) =>
  move(game, id, { type: 'play', round: 1, step: game.step, cards })
const ask = (game: Deal, id: string, mode: GameMode = 'honest') =>
  move(game, id, { type: 'ask', round: 1, step: game.step }, mode)
const give = (game: Deal, id: string, card: string) => move(game, id, { type: 'give', round: 1, step: game.step, card })

test('deal distributes all 53 cards one by one to the starter and clockwise neighbors', () => {
  const order = ['d','a','b','c']
  const deck = shuffledDeck()
  const game = deal(order, deck)
  assert.equal(new Set(deck).size, 53)
  assert.ok(deck.includes(JOKER))
  order.forEach((id, i) => assert.deepEqual(game.hands[id], deck.filter((_, j) => j % order.length === i)))
  assert.equal(game.turnId, null)
  for (const suit of ['C', 'D', 'S']) {
    const card = '7' + suit
    submitSeven(game, order.find(id => game.hands[id].includes(card))!, card)
  }
  assert.throws(() => play(game, 'd', '6S'))
  assert.throws(() => ask(game, 'd'))
  submitSeven(game, order.find(id => game.hands[id].includes('7H'))!, '7H')
  assert.equal(game.turnId, 'd')
})

test('only the open ends of the same suit are playable, including aces and kings', () => {
  const game = table(['6S','8H','AD','8S','5C','KH'], ['5S','2C'], ['4S','8C'])
  assert.deepEqual(actions(game,'a').moves, [['6S'],['8S'],['8H']])
  assert.throws(() => play(game, 'a', '5C'))
  assert.throws(() => play(game, 'a', 'AD'))
  assert.throws(() => play(game, 'a', '8H','6S'))
  assert.throws(() => play(game, 'b', '5S'))
  play(game,'a','6S')
  play(game,'b','5S')
  play(game,'c','4S')
  assert.throws(() => play(game,'a','5C'))
  const ends = table(['AH','KD'], ['AS'], ['2D'])
  for (const slot of ['6H','5H','4H','3H','2H','8D','9D','10D','JD','QD']) {
    ends.plays.push({ playerId: 'b', card: slot, slot })
  }
  assert.deepEqual(actions(ends,'a').moves, [['AH'], ['KD']])
})

test('a joker is a legal move only with its follower and never wraps around an end', () => {
  for (const suit of SUITS) {
    for (const [rank, gap] of [['5','6'], ['9','8']]) {
      const card = rank + suit
      const game = table([JOKER, card], [gap + suit], ['AD'])
      assert.throws(() => ask(game, 'a'))
      assert.throws(() => play(game, 'a', JOKER))
      assert.throws(() => play(game, 'a', JOKER, JOKER))
      assert.throws(() => play(game, 'a', card))
      assert.equal(game.step, 4)
      assert.equal(game.plays.length, 4)
      play(game, 'a', JOKER, card)
      assert.equal(game.bomb, gap + suit)
      assert.deepEqual(game.plays.slice(-2).map(p => p.slot), [game.bomb, card])
      assert.deepEqual(game.places, ['a'])
      assert.equal(actions(game, 'b').canAsk, true)
      ask(game, 'b')
      give(game, 'c', 'AD')
      assert.deepEqual(game.places, ['a','c','b'])
    }
  }
  const noWrap = table([JOKER, 'AS'], ['KH'], ['5S'])
  for (const slot of ['8S','9S','10S','JS','QS']) noWrap.plays.push({ playerId: 'b', card: slot, slot })
  assert.equal(actions(noWrap, 'a').canAsk, true)
})

test('a player may give away their final bomb and go out, skipping finished seats', () => {
  const game = table(['JOKER', '5S', '4S'], ['2D'], ['6S'])
  play(game,'a','5S',JOKER)
  ask(game,'b')
  assert.throws(() => give(game,'b','2D'))
  give(game,'c','6S')
  assert.deepEqual(game.places, ['c'])
  assert.equal(game.turnId, 'a')
  assert.equal(game.bomb, '6S')
  assert.equal(actions(game,'b').canAsk, false)
  assert.deepEqual(game.hands.b, ['2D','6S'])
  play(game,'a','4S')
  assert.deepEqual(game.places, ['c','a','b'])
})

test('the same player can give a card again when it returns to their hand', () => {
  for (const mode of ['honest', 'bluff'] as const) {
    const game = table(['AH','5H','4H'], ['AS','6H','3H','2H'], ['8S'])
    ask(game, 'a', mode)
    give(game, 'b', 'AS')
    play(game, 'b', '6H')
    play(game, 'c', '8S')
    play(game, 'a', '5H')
    ask(game, 'b', mode)
    give(game, 'a', 'AS')
    play(game, 'a', '4H')
    play(game, 'b', '3H')
    ask(game, 'a', mode)
    assert.deepEqual(actions(game, 'b', mode), { moves: [['AS']], canAsk: false, bluffLocked: false })
    move(game, 'b', { type: 'give', round: 1, step: game.step, card: 'AS' }, mode)
    assert.deepEqual(game.hands.a, ['AH','AS'])
    assert.deepEqual(actions(game, 'b', mode).moves, [['2H']])
  }
})

test('a joker may be given instead of a protected single', () => {
  const game = table(['AH'], [JOKER,'6S'], ['KC'])
  ask(game, 'a')
  assert.deepEqual(actions(game, 'b').moves, [[JOKER]])
  assert.throws(() => give(game, 'b', '6S'), /only playable single/)
  give(game, 'b', JOKER)
})

test('keep the only playable single even with several joker pairs in either mode', () => {
  for (const mode of ['honest', 'bluff'] as const) {
    const game = table([mode === 'bluff' ? '8H' : 'AH'], ['6S', 'AS', JOKER, '5S', '9D'], ['KC'])
    ask(game, 'a', mode)
    assert.deepEqual(actions(game, 'b', mode).moves, [['AS'], [JOKER], ['5S'], ['9D']])
    const before = structuredClone(game)
    const gift = { type: 'give', round: 1, step: game.step, card: '6S' } as const
    assert.throws(() => move(game, 'b', gift, mode), /only playable single/)
    assert.throws(() => move(game, 'b', { ...gift, card: 'KC' }, mode), /not in your hand/)
    assert.deepEqual(game, before)
    move(game, 'b', { ...gift, card: '5S' }, mode)
    assert.equal(game.turnId, 'b')
    assert.ok(game.hands.a.includes('5S'))
    assert.deepEqual(actions(game, 'b', mode).moves, [['6S'], [JOKER, '9D']])
  }
})

test('any gift is allowed with multiple playable singles, only joker pairs or no connections', () => {
  for (const hand of [['6S','8C','AS'], [JOKER,'5S'], ['AS','KH']]) {
    for (const card of hand) {
      const game = table(['AH'], hand, ['KC'])
      ask(game, 'a')
      assert.deepEqual(actions(game, 'b').moves, hand.map(c => [c]))
      give(game, 'b', card)
      assert.deepEqual(game.hands.a, ['AH', card])
    }
  }
})

test('the last card can be given even when playable, and the giver goes out', () => {
  for (const mode of ['honest', 'bluff'] as const) {
    const game = table(['AH'], ['8H'], ['KC'])
    ask(game, 'a', mode)
    assert.deepEqual(actions(game, 'b', mode).moves, [['8H']])
    move(game, 'b', { type: 'give', round: 1, step: game.step, card: '8H' }, mode)
    assert.deepEqual(game.places, ['b'])
    assert.equal(game.turnId, 'c')
    assert.deepEqual(game.hands.a, ['AH','8H'])
  }
})

test('an available joker pair counts as playable for both modes and playing it clears a bluff', () => {
  const game = table([JOKER, '5S', '4S'], ['AS','6D','8H','KH'], ['8S','6C','2C'])
  assert.deepEqual(actions(game, 'a'), { moves: [[JOKER, '5S']], canAsk: false, bluffLocked: false })
  assert.throws(() => ask(game, 'a'), /connecting move/)
  assert.deepEqual(actions(game, 'a', 'bluff'), { moves: [[JOKER, '5S']], canAsk: true, bluffLocked: false })
  ask(game, 'a', 'bluff')
  give(game, 'b', 'AS')
  play(game, 'b', '6D')
  play(game, 'c', '8S')
  const before = structuredClone(game)
  assert.throws(() => ask(game, 'a', 'bluff'), /twice/)
  assert.throws(() => play(game, 'a', '5S'))
  assert.deepEqual(game, before)
  assert.deepEqual(actions(game, 'a', 'bluff'), { moves: [[JOKER, '5S']], canAsk: false, bluffLocked: true })
  play(game, 'a', JOKER, '5S')
  play(game, 'b', '8H')
  play(game, 'c', '6C')
  assert.deepEqual(actions(game, 'a', 'bluff'), { moves: [['4S']], canAsk: true, bluffLocked: false })
  ask(game, 'a', 'bluff')
})

test('successive players can bluff independently and a forced ask always clears only its own lock', () => {
  const game = table([JOKER,'5H','AD'], ['AS','6D','8D','KH'], ['2C','5C'])
  ask(game, 'a', 'bluff')
  give(game, 'b', 'AS')
  ask(game, 'b', 'bluff')
  give(game, 'c', '2C')
  ask(game, 'c', 'bluff')
  give(game, 'a', JOKER)
  assert.deepEqual(game.bluffLocks, ['a', 'b'])
  assert.deepEqual(actions(game, 'a', 'bluff'), { moves: [], canAsk: true, bluffLocked: false })
  ask(game, 'a', 'bluff')
  give(game, 'b', '8D')
  assert.deepEqual(game.bluffLocks, ['b'])
  assert.equal(actions(game, 'b', 'bluff').bluffLocked, true)
  assert.throws(() => ask(game, 'b', 'bluff'), /twice/)
  play(game, 'b', '6D')
  play(game, 'c', JOKER, '5C')
  assert.deepEqual(game.bluffLocks, [])
  assert.deepEqual(actions(game, 'a', 'bluff'), { moves: [['8D']], canAsk: true, bluffLocked: false })
  ask(game, 'a', 'bluff')
})

test('all table sizes conserve physical cards and produce a complete ranking', () => {
  for (let size = MIN_SEATS; size <= MAX_SEATS; size++) {
    const game = deal(Array.from({length:size}, (_,i) => 'p'+i))
    for (const id of game.order) submitAllSevens(game, id)
    while (game.turnId) {
      assert.ok(game.step < 600)
      const id = game.request?.giverId ?? game.turnId
      const { moves, canAsk } = actions(game, id)
      if (game.request) give(game, id, moves[0][0])
      else if (canAsk) ask(game, id)
      else play(game, id, ...(moves.find(cards => cards.length === 2) ?? moves[0]))
      const cards = [...Object.values(game.hands).flat(), ...game.plays.map(p => p.card)]
      assert.equal(cards.length, 53)
      assert.equal(new Set(cards).size, 53)
      assert.equal(new Set(game.plays.map(p => p.slot)).size, game.plays.length)
    }
    assert.deepEqual(new Set(game.places), new Set(game.order))
  }
})
