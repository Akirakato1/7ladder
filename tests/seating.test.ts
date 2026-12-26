import assert from 'node:assert/strict'
import test from 'node:test'
import { authenticate, command, createRoom, join, PUBLIC, reconcile, restoreRoom, view } from '../server/room'
import { seatingOptions } from '../server/seating'
import { COUNTDOWN_MS, MAX_SEATS, MIN_SEATS, SEAT_SHUFFLE_MS } from '../shared/protocol'

test('every possible rematch roster changes clockwise play, even when seats are vacated', () => {
  for (let count = MIN_SEATS; count <= MAX_SEATS; count++) {
    const previous = Array.from({ length: count }, (_, i) => String(i))
    for (let mask = 0; mask < (1 << count); mask++) {
      const returning = previous.filter((_, i) => mask & (1 << i))
      if (returning.length < MIN_SEATS) continue
      const choices = seatingOptions(previous, returning)
      assert.ok(choices.length > 0)
      assert.equal(new Set(choices.map(order => order.join())).size, choices.length)
      if (returning.length === 3) {
        assert.deepEqual(new Set(choices.map(order => order.join())), new Set(['0,2,1', '1,0,2', '2,1,0']))
      }
      for (const order of choices) {
        const ids = order.map(i => returning[i])
        assert.deepEqual(new Set(ids), new Set(returning))
        if (ids.length === 3) {
          // Every player must now be followed by their old predecessor.
          ids.forEach((id, i) => assert.equal(ids[(i+1) % 3], returning[(returning.indexOf(id)+2) % 3]))
        } else {
          ids.forEach((id, i) => {
            assert.notEqual(id, previous[i])
            assert.notEqual(id, returning[i])
          })
          assert.ok(ids.some((id, i) => ids[(i+1) % ids.length] !== returning[(returning.indexOf(id)+1) % ids.length]))
        }
      }
    }
    // Two rounds ago is eligible again. Every move has a legal inverse.
    for (const choice of seatingOptions(previous, previous)) {
      const next = choice.map(i => previous[i])
      assert.ok(seatingOptions(next, next).some(option => option.every((i, pos) => next[i] === previous[pos])))
    }
  }
})

for (let n = MIN_SEATS; n <= MAX_SEATS; n++) {
  test(n + ' seats stay in sync across four deals and a reconnect mid-shuffle', () => {
    let now = 1_700_000_000_000
    let room = createRoom('TEST', n, now)
    const seats = Array.from({ length: n }, (_, i) => join(room, 'Player ' + i))
    const sessions = seats.map(s => authenticate(room, { type: 'hello', playerToken: s.playerToken }))
    const online = new Set(seats.map(s => s.playerId))
    let last = [...online]
    let starter = last[0]
    for (let round = 1; round <= 4; round++) {
      for (const session of sessions) {
        command(room, session, round === 1 ? { type: 'ready', ready: true } :
          { type: 'vote', round: round - 1, yes: true }, online, now)
      }
      reconcile(room, online, now)
      now += COUNTDOWN_MS
      reconcile(room, online, now)
      const seats = room.players.map(p => p.id)
      if (round === 1) {
        assert.deepEqual(seats, last)
      } else {
        const board = view(room, PUBLIC, online)
        assert.equal(board.phase, 'shuffling')
        assert.equal(board.round, round)
        assert.equal(board.starterId, starter)
        assert.equal(board.countdownEndsAt, now + SEAT_SHUFFLE_MS)
        assert.deepEqual(board.shuffleFrom, last)
        assert.equal(seats.filter((id, i) => id === last[i]).length, n === 3 ? 1 : 0)
        if (n === 3) {
          const prior = last.indexOf(starter)
          assert.equal(seats[(seats.indexOf(starter) + 1) % n], last[(prior + 2) % n])
        }
        assert.equal(room.game, null)
        for (const session of sessions) {
          const { me, ...visible } = view(room, session, online)
          assert.deepEqual(me?.hand, [])
          assert.deepEqual(me?.moves, [])
          assert.deepEqual({ ...visible, me: null }, board)
          assert.throws(() => command(room, session, { type: 'ready', ready: true }, online, now))
          assert.throws(() => command(room, session, { type: 'ask', round, step: 0 }, online, now))
        }
        now += SEAT_SHUFFLE_MS
        room = restoreRoom(structuredClone(room), now - 1)
        reconcile(room, online, now - 1)
        assert.deepEqual(view(room, PUBLIC, online), board)
        reconcile(room, online, now)
      }
      assert.equal(room.phase, 'playing')
      assert.equal(view(room, PUBLIC, online).shuffleFrom, undefined)
      assert.equal(room.turnStartedAt, now)
      assert.equal(room.game!.turnId, starter)
      const start = seats.indexOf(starter)
      assert.deepEqual(room.game!.order, seats.slice(start).concat(seats.slice(0, start)))
      const original = structuredClone(room.game)
      reconcile(room, online, ++now)
      assert.deepEqual(room.game, original)

      for (let turn = 0; room.game!.turnId; turn++) {
        assert.ok(turn < 500)
        const { request, turnId, step } = room.game!
        const session = sessions.find(s => s.playerId === (request?.giverId ?? turnId))!
        const [cards] = view(room, session, online).me!.moves
        command(room, session, request ? { type: 'give', card: cards[0], round, step } :
          cards ? { type: 'play', cards, round, step } : { type: 'ask', round, step }, online, ++now)
      }
      assert.equal(room.phase, 'finished')
      starter = room.game!.places[0]
      last = seats
    }
  })
}
