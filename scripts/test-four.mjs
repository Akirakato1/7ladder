// Play three full four-seat rounds in one room, then continue without the winner.
// Run with Node 22 against Wrangler, or set ROOMS_ORIGIN to another running game.
import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { photo } from '../tests/photo-fixture.mjs'

const base = new URL('/api/rooms', process.env.ROOMS_ORIGIN ?? 'http://127.0.0.1:8787')
const sockets = []
const players = []
const defaults = { mode: 'honest', autoSevens: true }

async function post(path, data) {
  const result = await fetch(base.href + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: AbortSignal.timeout(12_000),
  })
  assert.equal(result.status, 201, 'Room creation or join failed')
  return result.json()
}

async function connect(code, credentials) {
  const url = new URL(base.href + '/' + code + '/ws')
  url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  sockets.push(socket)
  const stop = new AbortController()
  const frames = on(socket, 'message', { signal: stop.signal, close: ['error', 'close'] })
  const times = []
  async function send(message) {
    // Respect the room's 30 messages per two seconds even on localhost.
    if (times.length === 25) await sleep(Math.max(0, times.shift() + 2100 - Date.now()))
    times.push(Date.now())
    socket.send(JSON.stringify(message))
  }
  await once(socket, 'open', { signal: AbortSignal.timeout(12_000) })
  await send({ type: 'hello', ...credentials })
  let serverNow
  async function read(match = () => true, type = 'state') {
    const timeout = setTimeout(() => stop.abort(), 15_000)
    try {
      while (true) {
        const { done, value } = await frames.next()
        assert.ok(!done, 'Lost socket before ' + type)
        const message = JSON.parse(value[0].data)
        assert.equal(message.type, type, message.error)
        if (match(message.room)) {
          serverNow = message.now
          return message.room
        }
      }
    } finally {
      clearTimeout(timeout)
    }
  }
  return { send, read, get serverNow() { return serverNow } }
}

function nextActive(state, id) {
  const index = state.players.findIndex(p => p.id === id)
  return [...state.players.slice(index + 1), ...state.players.slice(0, index)].find(p => !p.place)?.id
}

async function playSeries() {
  const { code, hostToken } = await post('', { seats: 4 })
  const board = await connect(code, { hostToken })
  for (const name of ['Rin', 'Aki', 'Hana', 'Jin']) {
    const { playerId: id, playerToken } = await post('/' + code + '/join', { name, avatar: photo })
    const client = await connect(code, { playerToken })
    players.push({ id, name, total: 0, ...client })
    assert.deepEqual((await client.read()).settings, defaults)
    await client.send({ type: 'ready', ready: true })
  }
  const seat = id => players.find(p => p.id === id)
  const allPlayers = [...players]
  async function sync(match) {
    const [state, ...views] = await Promise.all([board, ...players].map(c => c.read(match)))
    assert.equal(state.code, code)
    assert.equal(state.me, null)
    assert.equal(state.isHost, true)
    // Sockets are still in the old clockwise order on the shuffle frame.
    const expected = players.map(p => p.id)
    if (state.phase === 'shuffling') {
      assert.deepEqual(state.shuffleFrom, expected)
      assert.deepEqual(state.players.map(p => p.id).sort(), [...expected].sort())
    } else {
      assert.equal(state.shuffleFrom, undefined)
      assert.deepEqual(state.players.map(p => p.id), expected)
    }
    assert.deepEqual(state.settings, defaults)
    assert.ok(!/"(hand|gift|given|giftFallback|moves|canAsk|bluffLocked|bluffLocks|token|playerToken|hostToken)":/.test(JSON.stringify(state)))
    for (const [i, view] of views.entries()) {
      assert.ok(isDeepStrictEqual({ ...view, me: null, isHost: true }, state), 'Public results diverged')
      assert.equal(view.me.id, players[i].id)
      assert.equal(view.me.hand.length, state.players.find(p => p.id === view.me.id).count)
      assert.equal(view.me.bluffLocked, false)
      assert.ok(!('given' in view.me) && !('giftFallback' in view.me))
      assert.ok(!('autoSevens' in view.me))
      players[i].me = view.me
    }
    return state
  }

  const first = await sync(s => s.phase === 'countdown')
  let dealAt = first.countdownEndsAt
  let starter = players[0]
  for (let round = 1; round <= 4; round++) {
    let state = await sync()
    assert.ok(board.serverNow >= dealAt, 'Dealt before the countdown or shuffle finished')
    assert.equal(state.round, round)
    assert.equal(state.phase, 'playing')
    assert.equal(state.countdownEndsAt, null)
    assert.equal(state.starterId, starter.id)
    assert.equal(state.turnId, starter.id)
    assert.equal(state.winnerId, null)
    assert.deepEqual(state.plays.map(p => p.card).sort(), ['7C', '7D', '7H', '7S'])
    const deck = [...players.flatMap(p => p.me.hand), ...state.plays.map(p => p.card)]
    assert.equal(deck.length, 53)
    assert.equal(new Set(deck).size, 53)
    for (const p of state.players) {
      const offset = (players.indexOf(seat(p.id)) - players.indexOf(starter) + players.length) % players.length
      const dealt = p.count + state.plays.filter(play => play.playerId === p.id).length
      assert.equal(dealt, Math.floor((52 - offset) / players.length) + 1)
      assert.equal(p.total, seat(p.id).total)
      assert.equal(p.points, 0)
      assert.equal(p.place, null)
      assert.equal(p.vote, null)
      assert.equal(seat(p.id).me.gift, null)
    }

    const finish = []
    let gifts = 0
    while (state.phase === 'playing') {
      const { step, request, turnId, bomb } = state
      assert.ok(step < 300, 'Round stalled')
      const actor = seat(request?.giverId ?? turnId)
      const { moves, canAsk } = actor.me
      assert.equal(canAsk, !request && moves.length === 0)
      if (request) assert.ok(moves.length && moves.every(m => m.length === 1))
      const action = request ? { type: 'give', card: (moves.find(([id]) => id === bomb) ?? moves[0])[0] }
        : moves.length ? { type: 'play', cards: moves.find(m => m.length === 2) ?? moves[0] }
          : { type: 'ask' }
      await actor.send({ ...action, round, step })
      state = await sync()
      assert.equal(state.step, step + 1)
      if (action.type === 'ask') {
        assert.deepEqual(state.request, { askerId: turnId, giverId: nextActive(state, turnId) })
      } else if (state.phase === 'playing') {
        assert.equal(state.turnId, nextActive(state, turnId))
      }
      if (request) {
        gifts++
        for (const p of players) {
          if (p === actor || p.id === turnId) assert.equal(p.me.gift.card, action.card)
          else assert.equal(p.me.gift, null)
        }
      }
      if (!actor.me.hand.length) finish.push(actor)
      if (state.phase === 'playing') {
        for (const p of state.players) assert.equal(p.total, seat(p.id).total, 'Scored before round ended')
      }
    }
    assert.equal(state.phase, 'finished')
    assert.equal(finish.length, players.length - 1)
    finish.push(players.find(p => p.me.hand.length))
    assert.equal(state.winnerId, finish[0].id)
    assert.equal(state.countdownEndsAt, null)
    for (const [i, p] of finish.entries()) {
      const result = state.players.find(r => r.id === p.id)
      p.total += players.length - 1 - i
      assert.equal(result.place, i + 1)
      assert.equal(result.points, players.length - 1 - i)
      assert.equal(result.total, p.total)
      assert.equal(result.vote, null)
    }
    const standings = [...players].sort((a, b) => b.total - a.total)
    console.log(`Round ${round}: ${starter.name} started, ${finish[0].name} won, ${gifts} gifts. Totals ${standings.map(p => p.name + ' ' + p.total).join(', ')}`)

    async function vote(p, yes) {
      await p.send({ type: 'vote', round, yes })
      const next = await sync()
      assert.equal(next.phase, 'finished')
      assert.equal(next.players.find(r => r.id === p.id).vote, yes)
      for (const result of next.players) assert.equal(result.total, seat(result.id).total)
      return next.countdownEndsAt
    }
    // Even three yes votes must wait for the final voter.
    for (const p of finish.slice(1)) assert.equal(await vote(p, true), null)
    const winner = finish[0]
    let voteDeadline = await vote(winner, false)
    assert.ok(voteDeadline)
    if (round === 4) {
      const ended = await sync()
      assert.equal(ended.phase, 'ended')
      assert.equal(ended.round, 4)
      assert.equal(ended.countdownEndsAt, null)
      const best = Math.max(...allPlayers.map(p => p.total))
      const leaders = allPlayers.filter(p => p.total === best)
      assert.deepEqual(ended.champions.map(p => p.id).sort(), leaders.map(p => p.id).sort())
      for (const { avatar, total } of ended.champions) {
        assert.equal(total, best)
        const portrait = await fetch(new URL(avatar, base), { signal: AbortSignal.timeout(8000) })
        assert.equal(portrait.status, 200)
        assert.equal(Buffer.from(await portrait.arrayBuffer()).toString('base64'), photo.split(',')[1])
      }
      const refresh = await connect(code, {})
      assert.deepEqual(await refresh.read(), { ...ended, isHost: false })
      break
    } else if (round === 3) {
      starter = players[(players.indexOf(winner) + 1) % players.length]
      await winner.read(() => true, 'satOut')
      players.splice(players.indexOf(winner), 1)
    } else {
      await sleep(100)
      const reset = await vote(winner, true)
      assert.ok(reset > voteDeadline, 'Changing a vote must reset the timer')
      assert.equal(await vote(winner, true), reset, 'Repeated vote must not restart the timer')
      voteDeadline = reset
      starter = winner
    }

    const shuffle = await sync()
    assert.equal(shuffle.phase, 'shuffling')
    assert.equal(shuffle.round, round + 1)
    assert.equal(shuffle.starterId, starter.id)
    assert.equal(shuffle.turnId, null)
    assert.equal(shuffle.winnerId, null)
    assert.deepEqual(shuffle.plays, [])
    assert.ok(board.serverNow >= voteDeadline)
    dealAt = shuffle.countdownEndsAt
    assert.equal(dealAt - board.serverNow, 4600)
    const order = shuffle.players.map(p => p.id)
    for (const p of shuffle.players) {
      assert.equal(p.total, seat(p.id).total)
      assert.equal(p.vote, null)
      assert.equal(p.place, null)
      assert.equal(p.count, 0)
      const { hand, moves, canAsk, gift } = seat(p.id).me
      assert.deepEqual({ hand, moves, canAsk, gift }, { hand: [], moves: [], canAsk: false, gift: null })
    }
    const from = shuffle.shuffleFrom
    if (order.length === 3) {
      // A three-seat flip swaps two players in the continuing lineup.
      assert.equal(order.filter((id, i) => id === from[i]).length, 1)
    } else {
      assert.ok(order.every((id, i) => id !== from[i] && id !== state.players[i].id))
      assert.ok(order.some((id, i) => order[(i + 1) % order.length] !== from[(from.indexOf(id) + 1) % from.length]),
        'Rotating the whole circle does not change who follows whom')
    }
    // Keep the original connections, now in the order used by the next deal.
    players.splice(0, players.length, ...order.map(seat))
  }
  console.log('Passed three four-player rounds, a three-player rematch and the final championship screen.')
}

try {
  await playSeries()
} finally {
  for (const socket of sockets) socket.close()
}
