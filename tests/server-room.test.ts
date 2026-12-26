import assert from 'node:assert/strict'
import test from 'node:test'
import {
  authenticate, command, createRoom, join, reconcile, restoreRoom, view,
} from '../server/room'
import { SEAT_SHUFFLE_MS, type ClientMessage, type GameMode } from '../shared/protocol'

const start = 1_700_000_000_000
const hello = { type: 'hello' } as const

function lobby(seats: number | null = 3) {
  const room = createRoom('KJHP', seats, start)
  const board = authenticate(room, hello)
  const host = authenticate(room, { ...hello, hostToken: room.hostToken! })
  const a = join(room, ' Ada ')
  const b = join(room, 'Bo')
  const c = join(room, 'Cal')
  const ada = authenticate(room, { ...hello, playerToken: a.playerToken })
  const bo = authenticate(room, { ...hello, playerToken: b.playerToken })
  const cal = authenticate(room, { ...hello, playerToken: c.playerToken })
  const online = new Set([a.playerId, b.playerId, c.playerId])
  const send = (actor: typeof board, action: ClientMessage, now = start) => {
    command(room, actor, action, online, now)
    reconcile(room, online, now)
  }
  const ready = () => {
    send(ada, { type: 'ready', ready: true })
    send(bo, { type: 'ready', ready: true })
    send(cal, { type: 'ready', ready: true })
  }
  return { room, board, host, a, b, c, ada, bo, cal, online, send, ready }
}

function manualDeal() {
  const game = lobby()
  game.send(game.host, { type: 'settings', settings: { autoSevens: false } })
  game.ready()
  reconcile(game.room, game.online, start + 5000)
  assert.equal(game.room.phase, 'sevens')
  return game
}

test('seat limits, trimmed names and duplicate names are enforced on the server', () => {
  for (const value of [1, 2, 3.5, 7, 8, '3', undefined]) {
    assert.throws(() => createRoom('KJHP', value, start))
  }
  const { room, board, online } = lobby(4)
  assert.equal(view(room, board, online).players[0].name, 'Ada')
  for (const name of [' ada ', '', '   ', 'a'.repeat(21), 'x\ny', {}]) {
    assert.throws(() => join(room, name))
  }
  join(room, 'Cy')
  assert.throws(() => join(room, 'Dee'))
})

test('open seating cannot start below three or admit a seventh player', () => {
  const { room, host, send, cal } = lobby(null)
  send(cal, { type: 'leave' })
  assert.throws(() => send(host, { type: 'lock', locked: true }))
  for (const name of ['Cal', 'Dan', 'Eli', 'Fumi']) join(room, name)
  assert.throws(() => join(room, 'Gil'))
})

test('an open lobby waits for host lock and permits cancellation', () => {
  const { room, ready, host, send, bo } = lobby(null)
  ready()
  assert.equal(room.phase, 'lobby')
  send(host, { type: 'lock', locked: true })
  assert.equal(room.countdownEndsAt, start + 5000)
  assert.throws(() => join(room, 'Dee'))
  send(host, { type: 'lock', locked: false })
  assert.equal(room.countdownEndsAt, null)
  send(host, { type: 'lock', locked: true })
  send(bo, { type: 'ready', ready: false })
  assert.equal(room.countdownEndsAt, null)
})

test('fixed seating waits for all seats, and disconnect cancels ready and the outstanding alarm', () => {
  const { room, ready, online, send, bo, b } = lobby(4)
  ready()
  assert.equal(room.phase, 'lobby')
  const c = join(room, 'Dee')
  online.add(c.playerId)
  send(authenticate(room, { ...hello, playerToken: c.playerToken }), { type: 'ready', ready: true })
  assert.equal(room.phase, 'countdown')
  online.delete(b.playerId)
  reconcile(room, online, start + 1000)
  online.add(b.playerId)
  reconcile(room, online, start + 5001)
  assert.equal(room.phase, 'lobby')
  send(bo, { type: 'ready', ready: true }, start + 5100)
  reconcile(room, online, start + 10099)
  assert.equal(room.phase, 'countdown')
  reconcile(room, online, start + 10100)
  assert.equal(room.phase, 'playing')
  assert.equal(room.game!.plays.length, 4)
})

test('seats are credentialed, host controls transfer and old host credentials are revoked', () => {
  const { room, host, board, ada, a, b, online, send } = lobby(null)
  assert.throws(() => authenticate(room, { ...hello, playerToken: a.playerId }))
  const hostToken = room.hostToken!
  const both = authenticate(room, { ...hello, playerToken: a.playerToken, hostToken })
  assert.equal(view(room, both, online).me?.id, a.playerId)
  assert.equal(view(room, both, online).isHost, true)
  for (const actor of [ada, board]) {
    assert.throws(() => send(actor, { type: 'remove', playerId: b.playerId }))
    assert.throws(() => send(actor, { type: 'transfer', playerId: a.playerId }))
    assert.throws(() => send(actor, { type: 'lock', locked: true }))
  }
  send(host, { type: 'transfer', playerId: a.playerId })
  assert.equal(view(room, ada, online).isHost, true)
  assert.equal(view(room, host, online).isHost, false)
  const stale = authenticate(room, { ...hello, hostToken })
  assert.throws(() => send(stale, { type: 'lock', locked: true }))
  assert.throws(() => send(ada, { type: 'leave' }))
  send(ada, { type: 'remove', playerId: b.playerId })
  assert.throws(() => authenticate(room, { ...hello, playerToken: b.playerToken }))
})

test('public boards and host screens never receive anyone’s cards or tokens', () => {
  const { room, board, host, ada, bo, cal, a, b, c, online } = manualDeal()
  const hand = view(room, ada, online).me!.hand
  const other = view(room, bo, online).me!.hand
  const third = view(room, cal, online).me!.hand
  assert.deepEqual([hand.length, other.length, third.length], [18,18,17])
  assert.equal(new Set([...hand, ...other, ...third]).size, 53)
  for (const actor of [host, board]) {
    const state = view(room, actor, online)
    assert.equal(state.me, null)
    assert.equal(state.players[1].count, 18)
    const serialized = JSON.stringify(state)
    for (const secret of [...hand, ...other, ...third, a.playerToken, b.playerToken, c.playerToken, room.hostToken!]) {
      assert.ok(!serialized.includes(JSON.stringify(secret)))
    }
  }
  const restored = structuredClone(room)
  online.delete(a.playerId)
  reconcile(restored, online, start + 9000)
  assert.equal(view(restored, board, online).players[0].connected, false)
  const returning = authenticate(restored, { ...hello, playerToken: a.playerToken })
  assert.deepEqual(view(restored, returning, online).me!.hand, hand)
  assert.equal(view(restored, returning, online).settings.autoSevens, false)
})

test('Honest and auto-sevens default on for the room, with no personal switch', () => {
  const { room, board, host, ada, bo, cal, a, online, send, ready } = lobby()
  for (const p of [ada, bo, cal, host, board]) {
    const state = view(room, p, online)
    assert.deepEqual(state.settings, { mode: 'honest', autoSevens: true })
    assert.ok(!state.me || !('autoSevens' in state.me))
  }
  assert.throws(() => send(ada, { type: 'autoSevens', enabled: false } as unknown as ClientMessage))
  ready()
  reconcile(room, online, start + 5000)
  for (const p of [ada, bo, cal]) assert.ok(!view(room, p, online).me!.hand.some(card => card.startsWith('7')))
  assert.equal(room.phase, 'playing')
  const publicView = view(room, board, online)
  assert.ok(publicView.players.every(p => !('autoSevens' in p)))
  assert.equal(publicView.plays.length, 4)
  assert.equal(publicView.turnId, a.playerId)
  assert.throws(() => send(host, { type: 'settings', settings: { mode: 'bluff' } }), /locked/)
  send(host, { type: 'pause', paused: true })
  assert.throws(() => send(host, { type: 'settings', settings: { autoSevens: false } }), /locked/)
})

test('creation accepts full settings only, and updates reject empty, invalid or extra fields', () => {
  const settings = { mode: 'bluff', autoSevens: false }
  assert.deepEqual(createRoom('KJHP', 4, start, settings).settings, settings)
  const { room, host, send, ready } = lobby()
  ready()
  const snapshot = structuredClone(room)
  for (const input of [null, [], false, {}, { mode: 'bad' }, { autoSevens: 0 }, { ...settings, mode: null },
    { ...settings, autoSevens: 'false' }, { ...settings, extra: 'secret' }]) {
    assert.throws(() => createRoom('KJHP', 3, start, input), /Invalid room settings/)
    assert.throws(() => send(host, { type: 'settings', settings: input } as ClientMessage), /Invalid room settings/)
  }
  for (const input of [{ mode: 'bluff' }, { autoSevens: true }]) {
    assert.throws(() => createRoom('KJHP', 3, start, input), /Invalid room settings/)
  }
  assert.throws(() => send(host, { type: 'settings' } as ClientMessage), /Invalid room settings/)
  assert.deepEqual(room, snapshot)
})

test('only the current host can edit settings, and real changes restart a ready countdown', () => {
  const { room, board, host, ada, a, online, send, ready } = lobby()
  const edit = { type: 'settings', settings: { mode: 'bluff' } } as const
  for (const actor of [board, ada]) assert.throws(() => send(actor, edit), /Only the host/)
  send(host, { type: 'transfer', playerId: a.playerId })
  assert.throws(() => send(host, edit), /Only the host/)
  ready()
  send(ada, edit, start + 1000)
  assert.equal(room.countdownEndsAt, start + 6000)
  send(ada, { type: 'settings', settings: { autoSevens: false } }, start + 1100)
  send(ada, edit, start + 5000)
  assert.equal(room.countdownEndsAt, start + 6100)
  assert.ok(room.players.every(p => p.ready))
  assert.deepEqual(view(room, board, online).settings, { mode: 'bluff', autoSevens: false })
  const enable = { type: 'settings', settings: { autoSevens: true } } as const
  assert.throws(() => send(ada, enable, start + 6100), /locked/)
  reconcile(room, online, start + 6100)
  assert.equal(room.phase, 'sevens')
  assert.equal(room.game!.plays.length, 0)
  assert.throws(() => send(ada, enable, start + 6200), /locked/)
  assert.equal(room.game!.plays.length, 0)
  send(ada, { type: 'reset' })
  assert.deepEqual(room.settings, { mode: 'bluff', autoSevens: false })
})

test('pause, stale moves, duplicate sevens, reset and seat release', () => {
  const { room, host, ada, bo, cal, board, online, send } = manualDeal()
  const actor = [ada, bo, cal].find(s => room.game!.hands[s.playerId!].includes('7S'))!
  const action = { type: 'seven', round: 1, card: '7S' } as const
  assert.throws(() => send(ada, { type: 'pause', paused: true }))
  send(host, { type: 'pause', paused: true })
  assert.throws(() => send(actor, action))
  assert.equal(view(room, board, online).paused, true)
  send(host, { type: 'pause', paused: false })
  assert.throws(() => send(actor, { ...action, round: 0 }))
  assert.throws(() => send(actor === ada ? bo : ada, action))
  assert.throws(() => send(board, action))
  assert.throws(() => send(bo, { type: 'leave' }))
  assert.throws(() => send(bo, { type: 'vote', yes: true, round: 1 }))
  send(actor, action)
  send(actor, action)
  assert.equal(room.game!.plays.length, 1)
  assert.throws(() => send(bo, { type: 'reset' }))
  send(host, { type: 'reset' })
  send(bo, { type: 'leave' })
  assert.equal(view(room, ada, online).players.length, 2)
})

function fourSeats(mode: GameMode = 'honest') {
  const setup = lobby(4)
  const { room, ada, bo, cal, online, send } = setup
  send(setup.host, { type: 'settings', settings: { mode } })
  const seat = join(room, 'Dan')
  online.add(seat.playerId)
  const players = [ada, bo, cal, authenticate(room, { ...hello, playerToken: seat.playerToken })]
  for (const p of players) send(p, { type: 'ready', ready: true })
  reconcile(room, online, start + 5000)
  return { ...setup, players, ids: players.map(p => p.playerId!) }
}

test('turn clock survives replays and reconnects, restarting on asks, transfers and resume', () => {
  const { room, board, players, ids, online, send, host } = fourSeats()
  const clock = () => view(room, board, online).turnStartedAt - start
  assert.equal(clock(), 5000)
  room.game!.hands[ids[0]] = ['AH']
  room.game!.hands[ids[1]] = ['KH','6S']
  const ask = { type: 'ask', step: 4, round: 1 } as const
  send(players[0], ask, start + 6200)
  assert.equal(clock(), 6200)
  send(players[0], ask, start + 6300)
  assert.equal(clock(), 6200)
  send(players[1], { type: 'give', step: 5, round: 1, card: 'KH' }, start + 8100)
  assert.equal(room.game!.turnId, ids[1])
  assert.equal(clock(), 8100)
  assert.equal(restoreRoom(structuredClone(room)).turnStartedAt, start + 8100)
  send(host, { type: 'pause', paused: true }, start + 9000)
  assert.equal(room.turnStartedAt, 0)
  send(host, { type: 'pause', paused: false }, start + 18000)
  assert.equal(clock(), 18000)
  send(players[1], { type: 'play', step: 6, round: 1, cards: ['6S'] }, start + 21000)
  assert.equal(clock(), 21000)
})

test('old per-seat preferences migrate once, preserving scores and in-progress sevens', () => {
  const { room } = lobby()
  Reflect.deleteProperty(room, 'settings')
  room.players[1].total = 9
  for (const manual of [false, true]) {
    const saved = structuredClone(room)
    for (const [i, p] of saved.players.entries()) Object.assign(p, { autoSevens: !manual && i === 1 })
    const restored = restoreRoom(saved)
    assert.deepEqual(restored.settings, { mode: 'honest', autoSevens: !manual })
    assert.ok(restored.players.every(p => !('autoSevens' in p)))
    assert.equal(restored.players[1].total, 9)
  }
  const setup = manualDeal()
  const holder = [setup.ada, setup.bo, setup.cal].find(p => setup.room.game!.hands[p.playerId!].includes('7S'))!
  setup.send(holder, { type: 'seven', round: 1, card: '7S' })
  const game = structuredClone(setup.room.game)
  Reflect.deleteProperty(setup.room, 'settings')
  Reflect.deleteProperty(setup.room.game!, 'bluffLocks')
  const restored = restoreRoom(setup.room)
  assert.deepEqual(restored.settings, { mode: 'honest', autoSevens: false })
  assert.deepEqual(restored.game, game)
  assert.deepEqual(restoreRoom(structuredClone(restored)), restored)
})

test('restoring a hand drops the old giveaway history while preserving the last gift and pending request', () => {
  const { room, send, players, ids } = fourSeats()
  const [a,b,c] = players
  room.game!.hands = { [ids[0]]: ['AH'], [ids[1]]: ['AS','KH'], [ids[2]]: ['JC','AD'], [ids[3]]: ['6D'] }
  send(a, { type: 'ask', round: 1, step: 4 })
  send(b, { type: 'give', card: 'AS', round: 1, step: 5 })
  send(b, { type: 'ask', round: 1, step: 6 })
  send(c, { type: 'give', card: 'JC', round: 1, step: 7 })
  send(c, { type: 'ask', round: 1, step: 8 })
  assert.deepEqual(restoreRoom(structuredClone(room)), room)
  assert.ok(!('given' in room.game!))
  const legacy = structuredClone(room)
  Object.assign(legacy.game!, { given: { [ids[1]]: ['AS'], [ids[2]]: ['JC'] } })
  const restored = restoreRoom(legacy)
  assert.deepEqual(restored, room)
  assert.deepEqual(restoreRoom(structuredClone(restored)), room)
})

test('older compatible rounds survive migration, and legacy room sizes return to unlocked seating', () => {
  const { room, ids } = fourSeats()
  const game = structuredClone(room.game)
  Reflect.deleteProperty(room, 'turnStartedAt')
  for (const p of room.players) Reflect.deleteProperty(p, 'avatar')
  restoreRoom(room, start + 7000)
  assert.deepEqual(room.game, game)
  assert.equal(room.turnStartedAt, start + 7000)
  assert.ok(room.players.every(p => p.avatar === 'grey'))

  room.players.splice(2)
  room.seats = 2
  room.locked = true
  room.players[0].total = 4
  Reflect.deleteProperty(room, 'turnStartedAt')
  restoreRoom(room)
  assert.equal(room.phase, 'lobby')
  assert.equal(room.locked, false)
  assert.equal(room.seats, 3)
  assert.equal(room.game, null)
  assert.equal(room.turnStartedAt, 0)
  assert.equal(room.players[0].total, 4)
  assert.deepEqual(room.players.map(p => p.id), ids.slice(0, 2))

  room.seats = 8
  for (const name of ['Cy', 'Dee', 'Eli', 'Finn', 'George']) join(room, name)
  Reflect.deleteProperty(room, 'turnStartedAt')
  restoreRoom(room)
  assert.equal(room.seats, 6)
  assert.equal(room.players.length, 7)
  assert.throws(() => join(room, 'Han'))
  assert.equal(room.phase, 'lobby')
})

test('a joker pair creates a bomb and only the two parties see a gifted card', () => {
  const { room, players, ids, online, send, board, host } = fourSeats()
  const game = room.game!
  const [a, b, c, d] = players
  game.hands = { [ids[0]]: ['JOKER','5S','4S'], [ids[1]]: ['KH'], [ids[2]]: ['6S','AH'], [ids[3]]: ['8C'] }
  const play = { type: 'play', cards: ['5S', 'JOKER'], round: 1, step: 4 } as const
  send(a, { ...play, cards: [...play.cards] })
  assert.equal(game.bomb, '6S')
  assert.equal(view(room, b, online).me?.canAsk, true)
  for (const p of [host, board, c, d]) {
    const state = view(room, p, online)
    assert.equal(state.request, null)
    assert.ok(!state.me?.canAsk)
    assert.ok(state.players.every(player => !('canAsk' in player)))
  }
  send(b, { type: 'ask', round: 1, step: 5 })
  assert.deepEqual(game.request, { askerId: ids[1], giverId: ids[2] })
  const gift = { type: 'give', round: 1, step: 6, card: 'AH' } as const
  assert.throws(() => send(d, gift))
  send(c, gift)
  send(c, gift)
  for (const p of [host, board, a, d]) {
    assert.ok(!JSON.stringify(view(room, p, online)).includes('"AH"'))
  }
  assert.equal(view(room, b, online).me?.gift?.card, 'AH')
  assert.equal(view(room, c, online).me?.gift?.card, 'AH')
  assert.equal(game.turnId, ids[2])
  assert.throws(() => send(c, { type: 'play', round: 1, step: 7, cards: ['6S'] }))
  assert.equal(view(room, c, online).me?.canAsk, true)
})

test('the displaced card can be given while the newly opened single is protected', () => {
  const { room, board, host, players, ids, send, online } = fourSeats()
  const [ada, bo, cal, dan] = players
  room.game!.hands = { [ids[0]]: ['JOKER','5S','AD'], [ids[1]]: ['KH'], [ids[2]]: ['4S','AH','6S'], [ids[3]]: ['8C'] }
  send(ada, { type: 'play', cards: ['JOKER', '5S'], round: 1, step: 4 })
  send(bo, { type: 'ask', round: 1, step: 5 })
  assert.deepEqual(view(room, cal, online).me!.moves, [['AH'], ['6S']])
  const unrestricted = structuredClone(room)
  unrestricted.game!.hands[ids[2]][0] = '2S'
  assert.equal(view(unrestricted, cal, online).me!.moves.length, 3)
  for (const actor of [board, host, ada, bo, dan]) {
    assert.deepEqual(view(room, actor, online), view(unrestricted, actor, online))
  }
  const gift = { type: 'give', card: '4S', round: 1, step: 6 } as const
  const snapshot = structuredClone(room)
  assert.throws(() => send(cal, gift, start + 9000), /only playable single/)
  assert.deepEqual(room, snapshot)
  send(cal, { ...gift, card: '6S' }, start + 9100)
  assert.deepEqual(view(room, cal, online).me!.moves, [['4S']])
  assert.equal(view(room, bo, online).me!.gift?.card, '6S')
})

test('only the giver sees the gift restriction after a bluff and reconnect', () => {
  const { room, board, host, players, ids, b, send, online } = fourSeats('bluff')
  const [ada, bo, cal, dan] = players
  room.game!.hands = { [ids[0]]: ['8H'], [ids[1]]: ['6S','KH'], [ids[2]]: ['AD'], [ids[3]]: ['8C'] }
  send(ada, { type: 'ask', round: 1, step: 4 })
  const restored = restoreRoom(structuredClone(room))
  const returning = authenticate(restored, { ...hello, playerToken: b.playerToken })
  const privateView = view(restored, returning, online)
  assert.deepEqual(privateView.me!.moves, [['KH']])
  const ordinary = structuredClone(room)
  ordinary.game!.hands[ids[1]][0] = '2S'
  for (const actor of [board, host, ada, cal, dan]) {
    const state = view(room, actor, online)
    assert.deepEqual(state, view(ordinary, actor, online))
  }
  const gift = { type: 'give', card: '6S', round: 1, step: 5 } as const
  assert.throws(() => send(bo, gift, start + 9000), /only playable single/)
  assert.deepEqual(room, restored)
  send(bo, { ...gift, card: 'KH' }, start + 9200)
  assert.equal(view(room, ada, online).me!.gift?.card, 'KH')
  assert.equal(room.game!.turnId, ids[1])
})

test('bluffs look identical to forced asks, including to the giver, with locks private across reconnects', () => {
  const { room, players, ids, online, send, board, host, a } = fourSeats('bluff')
  const [ada, bo, cal, dan] = players
  room.game!.hands = { [ids[0]]: ['6S','AD'], [ids[1]]: ['8D','AS','KH'], [ids[2]]: ['6D','KS'], [ids[3]]: ['2H'] }
  const forced = structuredClone(room)
  forced.game!.hands[ids[0]][0] = '2S'
  const ask = { type: 'ask', round: 1, step: 4 } as const
  assert.equal(view(room, ada, online).me!.canAsk, true)
  assert.deepEqual(view(room, ada, online).me!.moves, [['6S']])
  assert.throws(() => send(bo, ask), /Wait for your turn/)
  send(ada, ask)
  send(ada, ask)
  command(forced, ada, ask, online, start)
  assert.deepEqual(room.game!.bluffLocks, [ids[0]])
  assert.deepEqual(forced.game!.bluffLocks, [])
  for (const actor of [board, host, bo, cal, dan]) {
    assert.deepEqual(view(room, actor, online), view(forced, actor, online))
  }
  assert.deepEqual(view(room, bo, online).request, { askerId: ids[0], giverId: ids[1] })
  for (const actor of players) {
    const me = view(room, actor, online).me!
    assert.equal(me.canAsk, false)
    assert.equal(me.bluffLocked, false)
  }
  send(bo, { type: 'give', round: 1, step: 5, card: 'AS' })
  send(bo, { type: 'play', round: 1, step: 6, cards: ['8D'] })
  send(cal, { type: 'play', round: 1, step: 7, cards: ['6D'] })
  send(dan, { type: 'ask', round: 1, step: 8 })
  send(ada, { type: 'give', round: 1, step: 9, card: 'AD' })
  const saved = restoreRoom(structuredClone(room))
  const returning = authenticate(saved, { ...hello, playerToken: a.playerToken })
  const me = view(saved, returning, online).me!
  assert.deepEqual(me.moves, [['6S']])
  assert.equal(me.canAsk, false)
  assert.equal(me.bluffLocked, true)
  assert.throws(() => command(saved, returning, { ...ask, step: 10 }, online), /twice/)
  for (const actor of [board, host, bo, cal, dan]) {
    assert.ok(!view(saved, actor, online).me?.bluffLocked)
    assert.ok(!JSON.stringify(view(saved, actor, online)).includes('bluffLocks'))
  }
  send(host, { type: 'pause', paused: true })
  assert.equal(view(room, ada, online).me!.bluffLocked, false)
  send(host, { type: 'pause', paused: false })
  assert.equal(view(room, ada, online).me!.bluffLocked, true)
})

function finished(mode: GameMode = 'honest') {
  const setup = fourSeats(mode)
  const { room, players, ids, send, host } = setup
  const [a,b,c,d] = players
  const game = room.game!
  game.hands = { [ids[0]]: ['6D','AS'], [ids[1]]: ['8D'], [ids[2]]: ['5D'], [ids[3]]: [mode === 'bluff' ? '6S' : 'KH'] }
  send(host, { type: 'transfer', playerId: ids[1] })
  send(a, { type: 'play', round: 1, step: 4, cards: ['6D'] })
  send(b, { type: 'play', round: 1, step: 5, cards: ['8D'] })
  assert.equal(room.phase, 'playing')
  assert.equal(game.places[0], ids[1])
  send(c, { type: 'play', round: 1, step: 6, cards: ['5D'] })
  send(d, { type: 'ask', round: 1, step: 7 })
  const last = { type: 'give', round: 1, step: 8, card: 'AS' } as const
  send(a, last)
  send(a, last)
  assert.equal(room.phase, 'finished')
  assert.deepEqual(room.players.map(p => p.total), [1, 3, 2, 0])
  const vote = (index: number, yes: boolean, ms = 0) =>
    send(players[index], { type: 'vote', round: 1, yes }, start + 10000 + ms)
  return { ...setup, vote }
}

test('a rematch keeps Bluff mode but clears the previous hand’s bluff locks and last gift', () => {
  const { room, ids, vote, online } = finished('bluff')
  assert.deepEqual(room.game!.bluffLocks, [ids[3]])
  assert.equal(room.game!.gift?.card, 'AS')
  for (let i = 0; i < 4; i++) vote(i, true)
  reconcile(room, online, start + 15000)
  assert.equal(room.phase, 'shuffling')
  reconcile(room, online, start + 15000 + SEAT_SHUFFLE_MS)
  assert.deepEqual(room.settings, { mode: 'bluff', autoSevens: true })
  assert.equal(room.round, 2)
  assert.deepEqual(room.game!.bluffLocks, [])
  assert.equal(room.game!.gift, null)
})

test('host edits between rounds preserve every vote and restart the clock even for manual sevens', () => {
  const { room, a, ada, bo, host, ids, send, online, vote } = finished()
  const edit = { type: 'settings', settings: { autoSevens: false, mode: 'bluff' } } as const
  assert.throws(() => send(ada, edit), /Only the host/)
  assert.throws(() => send(host, edit), /Only the host/)
  vote(0, true)
  send(bo, { type: 'settings', settings: { mode: 'bluff' } }, start + 10100)
  assert.equal(room.countdownEndsAt, null)
  for (let i = 1; i < 4; i++) vote(i, true, 200)
  assert.equal(room.countdownEndsAt, start + 15200)
  send(bo, edit, start + 13000)
  send(bo, edit, start + 14000)
  assert.equal(room.countdownEndsAt, start + 18000)
  assert.ok(room.players.every(p => p.vote === true))
  reconcile(room, online, start + 15200)
  assert.equal(room.phase, 'finished')
  assert.throws(() => send(bo, { type: 'settings', settings: { mode: 'honest' } }, start + 18001), /locked/)
  reconcile(room, online, start + 18001)
  assert.equal(room.round, 2)
  assert.equal(room.phase, 'shuffling')
  reconcile(room, online, start + 18001 + SEAT_SHUFFLE_MS)
  assert.equal(room.phase, 'sevens')
  assert.deepEqual(ids.map(id => room.players.find(p => p.id === id)?.total), [1, 3, 2, 0])
  const restored = restoreRoom(structuredClone(room))
  const returning = authenticate(restored, { ...hello, playerToken: a.playerToken })
  const state = view(restored, returning, online)
  assert.deepEqual(state.settings, edit.settings)
  assert.equal(state.plays.length, 0)
  assert.equal(Object.values(restored.game!.hands).flat().filter(c => c.startsWith('7')).length, 4)
})

test('everyone votes, changes restart the countdown, retries do not, and the winner starts', () => {
  const { room, board, online, ids, vote, players, send } = finished()
  assert.deepEqual(view(room, board, online).players.map(p => p.place), [3,1,2,4])
  vote(0, true)
  vote(1, true)
  vote(2, true)
  assert.equal(room.countdownEndsAt, null)
  vote(3, true)
  assert.equal(room.countdownEndsAt, start + 15000)
  vote(3, false, 4000)
  vote(3, false, 4200)
  assert.equal(room.countdownEndsAt, start + 19000)
  reconcile(room, online, start + 15001)
  assert.equal(room.phase, 'finished')
  reconcile(room, online, start + 19000)
  assert.equal(room.phase, 'shuffling')
  assert.deepEqual(room.shuffle?.from, ids.slice(0, 3))
  reconcile(room, online, start + 19000 + SEAT_SHUFFLE_MS)
  assert.equal(room.phase, 'playing')
  assert.equal(room.game!.turnId, ids[1])
  assert.equal(room.game!.order[0], ids[1])
  assert.equal(room.round, 2)
  assert.deepEqual(ids.slice(0,3).map(id => room.players.find(p => p.id === id)?.total), [1,3,2])
  assert.ok(room.players.every(p => p.vote === null))
  assert.throws(() => send(players[1], { type: 'vote', round: 1, yes: false }))
})

test('a late change can save the game and the absent winner and host pass clockwise', () => {
  const { room, online, ids, vote } = finished()
  for (let i = 0; i < 4; i++) vote(i, i === 0 || i === 3)
  assert.equal(room.countdownEndsAt, start + 15000)
  vote(2, true, 200)
  assert.equal(room.countdownEndsAt, start + 15200)
  reconcile(room, online, start + 15000)
  assert.equal(room.phase, 'finished')
  reconcile(room, online, start + 15200)
  assert.equal(room.phase, 'shuffling')
  assert.equal(room.shuffle?.starterId, ids[2])
  reconcile(room, online, start + 15200 + SEAT_SHUFFLE_MS)
  // Cal follows the absent winner at the old table, then play follows
  // the flipped seating of the three remaining players.
  assert.deepEqual(room.game!.order, [ids[2], ids[0], ids[3]])
  assert.equal(room.hostPlayerId, ids[2])
})

test('cancelling a shuffle neither counts an extra round nor loses the previous seating', () => {
  const { room, online, ids, vote, players, send } = finished()
  for (let i = 0; i < 4; i++) vote(i, i !== 1)
  reconcile(room, online, start + 15000)
  const cancelled = room.countdownEndsAt!
  send(players[2], { type: 'reset' }, start + 15500)
  assert.equal(room.phase, 'lobby')
  assert.equal(room.round, 1)
  assert.deepEqual(room.players.map(p => p.id), [ids[0], ids[2], ids[3]])
  reconcile(room, online, cancelled)
  assert.equal(room.game, null)
  for (const i of [0,2,3]) send(players[i], { type: 'ready', ready: true }, cancelled + 100)
  reconcile(room, online, cancelled + 5100)
  assert.equal(room.round, 2)
  assert.equal(room.phase, 'shuffling')
  assert.equal(room.shuffle?.starterId, ids[2])
  assert.deepEqual(room.shuffle?.from, [ids[0], ids[2], ids[3]])
  assert.equal(room.players.filter((player, i) => player.id === room.shuffle?.from[i]).length, 1)
  reconcile(room, online, cancelled + 5100 + SEAT_SHUFFLE_MS)
  assert.equal(view(room, players[2], online).turnId, ids[2])
})

test('zero, one or two yes votes end the session after the full countdown on every screen', () => {
  for (const yeses of [0, 1, 2]) {
    const { room, online, vote, send, players, board, b } = finished()
    for (let i = 0; i < 3; i++) vote(i, i < yeses)
    assert.equal(room.countdownEndsAt, null)
    vote(3, false)
    vote(3, false, 1000)
    assert.equal(room.countdownEndsAt, start + 15000)
    assert.deepEqual(view(room, board, online).champions, [])
    reconcile(room, online, start + 14999)
    assert.equal(room.phase, 'finished')
    reconcile(room, online, start + 15000)
    assert.equal(room.phase, 'ended')
    assert.equal(room.countdownEndsAt, null)
    assert.equal(room.round, 1)
    const saved = restoreRoom(structuredClone(room), start + 20000)
    reconcile(saved, online, start + 30000)
    const reconnect = authenticate(saved, { ...hello, playerToken: b.playerToken })
    for (const user of [board, ...players, reconnect]) {
      const state = view(saved, user, online)
      assert.equal(state.phase, 'ended')
      assert.deepEqual(state.champions, [{ id: b.playerId, name: 'Bo', total: 3, avatar: 'grey' }])
    }
    assert.throws(() => vote(0, true, 6000))
    assert.throws(() => join(room, 'Newcomer'))
    assert.throws(() => send(players[1], { type: 'reset' }))
    assert.throws(() => send(players[1], { type: 'settings', settings: { mode: 'bluff' } }))
  }
})

test('changing a yes to a no restarts the clock before ending, and totals can tie', () => {
  const { room, board, online, vote, ids } = finished()
  room.players[0].total = 3
  for (let i = 0; i < 4; i++) vote(i, i !== 3)
  vote(0, false, 4999)
  assert.equal(room.countdownEndsAt, start + 19999)
  reconcile(room, online, start + 15000)
  assert.equal(room.phase, 'finished')
  reconcile(room, online, start + 19999)
  assert.equal(room.phase, 'ended')
  assert.deepEqual(view(room, board, online).champions.map(p => p.id), ids.slice(0, 2))
})

test('a past player can still win on points without keeping a seat, token or any private data', () => {
  const { room, board, b, players, ids, send, online, vote } = finished()
  const portrait = room.players[1].avatar = '/api/rooms/KJHP/avatar/' + b.playerId
  for (let i = 0; i < 4; i++) vote(i, i !== 1)
  reconcile(room, online, start + 15000)
  assert.throws(() => authenticate(room, { ...hello, playerToken: b.playerToken }))
  assert.equal(JSON.stringify(room).includes(b.playerToken), false)
  assert.deepEqual(view(room, board, online).shuffleFrom, [ids[0], ids[2], ids[3]])
  assert.deepEqual(new Set(room.players.map(p => p.id)), new Set([ids[0], ids[2], ids[3]]))
  assert.deepEqual(view(room, board, online).champions, [])
  assert.ok(!JSON.stringify(view(room, board, online)).includes(b.playerId))
  reconcile(room, online, start + 15000 + SEAT_SHUFFLE_MS)
  room.game!.hands = { [ids[0]]: ['8H','9H'], [ids[2]]: ['6H','5H','KH'], [ids[3]]: ['8S'] }
  for (const [i, card] of [[2,'6H'], [0,'8H'], [3,'8S'], [2,'5H'], [0,'9H']] as const) {
    send(players[i], { type: 'play', round: 2, step: room.game!.step, cards: [card] })
  }
  assert.deepEqual(room.players.map(p => p.total), [2, 2, 2])
  for (const i of [0, 2, 3]) send(players[i], { type: 'vote', round: 2, yes: false }, start + 20000)
  reconcile(room, online, start + 25000)
  const result = view(restoreRoom(structuredClone(room)), board, online)
  assert.equal(result.winnerId, ids[3])
  assert.deepEqual(result.champions, [{ id: b.playerId, name: 'Bo', total: 3, avatar: portrait }])
})

test('saved rooms with a complete but stalled vote start one countdown when restored', () => {
  const { room, vote } = finished()
  for (let i = 0; i < 4; i++) vote(i, false)
  Reflect.deleteProperty(room, 'pastPlayers')
  room.countdownEndsAt = null
  restoreRoom(room, start + 20000)
  assert.deepEqual(room.pastPlayers, [])
  assert.equal(room.countdownEndsAt, start + 25000)
  restoreRoom(room, start + 22000)
  assert.equal(room.countdownEndsAt, start + 25000)
})
