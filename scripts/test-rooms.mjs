// Run against an existing Wrangler dev server. Uses Node 22's native WebSocket.
import assert from 'node:assert/strict'
import { on } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { photo } from '../tests/photo-fixture.mjs'

const base = new URL('/api/rooms', process.env.ROOMS_ORIGIN ?? 'http://127.0.0.1:8787')
const sockets = new Set()
const defaults = { mode: 'honest', autoSevens: true }

async function request(path, body) {
  const response = await fetch(base.href + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  assert.ok(response.ok, `Room endpoint returned HTTP ${response.status}`)
  return response.json()
}

function connect(code, credentials = {}) {
  const url = new URL(`${base.href}/${code}/ws`)
  url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  sockets.add(socket)
  const stop = new AbortController()
  // Buffer broadcasts even while checking another client's view.
  const messages = on(socket, 'message', { close: ['error', 'close'], signal: stop.signal })
  // Bots can act much faster than people. Stay below 30 messages per 2s.
  const sent = []
  async function send(message) {
    if (sent.length >= 26) await sleep(Math.max(0, sent.shift() + 2050 - Date.now()))
    sent.push(Date.now())
    socket.send(JSON.stringify(message))
  }
  socket.onopen = () => send({ type: 'hello', ...credentials })

  async function receive(type, match = () => true) {
    const timer = setTimeout(() => stop.abort(), 12000)
    try {
      while (true) {
        const { done, value } = await messages.next()
        assert.ok(!done, `Socket closed before expected ${type}`)
        const message = JSON.parse(value[0].data)
        if (message.type === type && match(message.room)) return message.room
        assert.equal(message.type, 'state', `Unexpected ${message.type} waiting for ${type}: ${message.error ?? ''}`)
      }
    } catch (error) {
      if (stop.signal.aborted) throw new Error(`Timed out waiting for ${type}: ${match}`)
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    send, close: () => socket.close(),
    state: match => receive('state', match),
    satOut: () => receive('satOut'),
    async reject(action) {
      await send(action)
      await receive('error')
    },
  }
}

async function lobby(seats, settings) {
  const { code, hostToken } = await request('', { seats, settings })
  assert.ok(hostToken)
  const host = connect(code, { hostToken })
  const initial = await host.state()
  assert.equal(initial.isHost, true)
  assert.deepEqual(initial.settings, settings ?? defaults)
  const players = []
  for (const name of ['Alex', 'Sam', 'Jo', 'Kai', 'Eli', 'Yu'].slice(0, seats ?? 3)) {
    const avatar = name === 'Alex' ? 'tiger' : name === 'Sam' ? photo : undefined
    const { playerId: id, playerToken } = await request(`/${code}/join`, { name, avatar })
    const ws = connect(code, { playerToken })
    const { me, settings: received } = await ws.state()
    assert.equal(me.id, id)
    assert.deepEqual(received, initial.settings)
    assert.equal(me.bluffLocked, false)
    assert.ok(!('autoSevens' in me))
    players.push({ id, playerToken, ws })
  }
  const all = await host.state(r => r.players.length === players.length && r.players.every(p => p.connected))
  const photoUrl = `/api/rooms/${code}/avatar/${players[1].id}`
  assert.equal(all.players[0].avatar, 'tiger')
  assert.equal(all.players[1].avatar, photoUrl)
  assert.equal(all.players[2].avatar, 'grey')
  const image = await fetch(new URL(photoUrl, base), { signal: AbortSignal.timeout(8000) })
  assert.equal(image.headers.get('content-type'), 'image/jpeg')
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'), photo.split(',')[1])
  for (const p of players) await p.ws.send({ type: 'ready', ready: true })
  return { code, hostToken, host, players }
}

function checkPrivacy(view, secrets) {
  const payload = JSON.stringify(view)
  assert.ok(!secrets.some(value => payload.includes(JSON.stringify(value))), 'Private data leaked')
  for (const publicPart of [view, ...view.players]) {
    for (const key of ['deck', 'hand', 'canAsk', 'moves', 'bluffLocked', 'bluffLocks', 'given', 'giftFallback', 'autoSevens']) {
      assert.ok(!(key in publicPart), 'Unexpected public field: ' + key)
    }
  }
}

function nextActive(room, from) {
  const index = room.players.findIndex(p => p.id === from)
  return [...room.players.slice(index + 1), ...room.players.slice(0, index)].find(p => !p.place)?.id
}

const towardSeven = { A: '2', 2: '3', 3: '4', 4: '5', 5: '6', 6: '7', 8: '7', 9: '8', 10: '9', J: '10', Q: 'J', K: 'Q' }
let rejectedGifts = 0
async function chooseGift(giver, { round, step, bomb, plays }, circulate) {
  const { moves, hand } = giver.me
  assert.ok(moves.length && moves.every(m => m.length === 1 && hand.includes(m[0])))
  const allowed = moves.flat()
  // Check single-card connections independently of Joker pairs, using only
  // the giver's hand and the occupied slots on the public board.
  const slots = new Set(plays.map(p => p.slot))
  const singles = hand.filter(card => card !== 'JOKER' && !slots.has(card) &&
    slots.has(towardSeven[card.slice(0, -1)] + card.at(-1)))
  const keep = hand.length > 1 && singles.length === 1 ? singles[0] : null
  const expected = hand.filter(card => card !== keep)
  assert.ok(isDeepStrictEqual(new Set(allowed), new Set(expected)), 'Incorrect gift choices')
  if (keep) {
    await giver.ws.reject({ type: 'give', round, step, card: keep })
    rejectedGifts++
  }
  const preferred = circulate ? allowed.find(c => c === circulate) ?? allowed.find(c => !/^[68]/.test(c)) : bomb
  return allowed.includes(preferred) ? preferred : allowed[0]
}

async function checkGame() {
  const manual = { mode: 'honest', autoSevens: false }
  const { code, hostToken, host, players } = await lobby(6, manual)
  const board = connect(code)
  const tokens = [hostToken, ...players.map(p => p.playerToken)]
  const seat = id => players.find(p => p.id === id)

  // Read the same transition on every socket. Only me and isHost can differ.
  async function sync(match) {
    const [state, admin, ...privateViews] = await Promise.all(
      [board, host, ...players.map(p => p.ws)].map(c => c.state(match)),
    )
    assert.equal(state.me, null)
    assert.ok(admin.isHost && !state.isHost && !admin.me)
    const hands = privateViews.flatMap((view, i) => {
      assert.equal(view.me.id, players[i].id)
      return view.me.hand
    })
    const all = [...hands, ...state.plays.map(p => p.card)]
    if (state.phase === 'shuffling') {
      assert.equal(all.length, 0)
      assert.ok(privateViews.every(({ me }) => !me.moves.length && !me.canAsk && !me.bluffLocked && !me.gift))
    } else {
      assert.equal(state.shuffleFrom, undefined)
      assert.equal(all.length, 53)
      assert.equal(new Set(all).size, 53)
      assert.ok(all.includes('JOKER'))
    }
    // The joker's represented slot is public. The identity of its holder isn't.
    const hidden = hands.filter(card => card !== state.bomb)
    checkPrivacy(state, [...tokens, ...hidden])
    for (const v of [admin, ...privateViews]) {
      assert.ok(isDeepStrictEqual({ ...v, me: null, isHost: false }, state), 'Public states differ')
      if (!v.me) continue
      const { id, hand } = v.me
      assert.ok(!('given' in v.me) && !('giftFallback' in v.me))
      assert.equal(state.players.find(p => p.id === id).count, hand.length)
      checkPrivacy(v, [...tokens, ...hidden.filter(c => !hand.includes(c) && c !== v.me.gift?.card)])
      seat(id).me = v.me
    }
    return state
  }

  await host.state(r => r.phase === 'countdown')
  let state = await sync(r => r.phase === 'sevens')
  assert.deepEqual(state.settings, manual)
  await host.reject({ type: 'settings', settings: defaults })
  assert.equal(state.turnStartedAt, 0)
  assert.deepEqual(state.players.map(p => p.count), [9, 9, 9, 9, 9, 8])
  assert.equal(state.starterId, players[0].id)
  assert.ok(isDeepStrictEqual(await request('/' + code), state))
  const seven = card => ({ type: 'seven', card, round: state.round })
  const owner = card => players.find(p => p.me.hand.includes(card))
  await board.reject(seven('7D'))
  await players.find(p => p !== owner('7D')).ws.reject(seven('7D'))
  await owner('6S').ws.reject(seven('6S'))
  // Three independent submissions in reverse suit order without awaiting broadcasts.
  for (const card of ['7D', '7C', '7H']) await owner(card).ws.send(seven(card))
  state = await sync(r => r.plays.length === 3)
  assert.equal(state.phase, 'sevens')
  await players[0].ws.reject({ type: 'play', cards: ['6S'], step: state.step, round: state.round })
  await owner('7S').ws.send(seven('7S'))
  state = await sync(r => r.phase === 'playing')
  assert.ok(state.turnStartedAt > 0)
  assert.equal(state.turnId, players[0].id)
  assert.deepEqual(state.plays.map(p => p.slot).sort(), ['7C', '7D', '7H', '7S'])

  const first = players[0]
  const hand = first.me.hand
  first.ws.close()
  await board.state(r => !r.players[0].connected)
  first.ws = connect(code, { playerToken: first.playerToken })
  state = await sync(r => r.phase === 'playing' && r.players.every(p => p.connected))
  assert.deepEqual(first.me.hand, hand)
  assert.deepEqual(state.settings, manual)
  await host.reject({ type: 'settings', settings: defaults })
  const invalid = { type: 'play', cards: ['JOKER'], step: state.step, round: state.round }
  await first.ws.reject(invalid)
  await players[1].ws.reject({ ...invalid, cards: [players[1].me.hand[0]] })
  await first.ws.reject({ ...invalid, cards: [players[1].me.hand[0]] })

  let gifts = 0
  const retried = new Set()
  for (let actions = 0; state.phase === 'playing'; actions++) {
    assert.ok(actions < 300, 'Round stalled')
    const { round, step, turnId } = state
    const asker = seat(turnId)
    const actor = state.request ? seat(state.request.giverId) : asker
    const { moves, canAsk } = actor.me
    const cards = moves.find(m => m.includes('JOKER')) ?? moves[0]
    let action
    if (state.request) {
      const card = await chooseGift(actor, state)
      action = { type: 'give', round, step, card }
      if (!gifts) await asker.ws.reject(action)
    } else if (canAsk) {
      assert.equal(moves.length, 0)
      action = { type: 'ask', round, step }
    } else {
      assert.ok(cards?.length)
      if (!retried.has('play')) await actor.ws.reject({ type: 'ask', round, step })
      action = { type: 'play', round, step, cards }
    }

    await actor.ws.send(action)
    const after = await sync(r => r.step > step)
    if (action.type === 'ask') {
      assert.deepEqual(after.request, { askerId: turnId, giverId: nextActive(state, turnId) })
      assert.deepEqual(after.plays, state.plays)
    } else {
      if (action.type === 'give') {
        assert.deepEqual(after.lastGift, state.request)
        assert.equal(after.request, null)
        assert.ok(asker.me.hand.includes(action.card) && !actor.me.hand.includes(action.card))
        for (const p of players) {
          if (p === actor || p === asker) assert.equal(p.me.gift.card, action.card)
          else assert.equal(p.me.gift, null)
        }
        gifts++
        if (gifts === 1) assert.ok(isDeepStrictEqual(await request('/' + code), after))
      } else {
        assert.equal(after.plays.length, state.plays.length + cards.length)
        if (cards.length === 2) assert.equal(after.bomb, after.plays.find(p => p.card === 'JOKER').slot)
      }
      if (after.phase === 'playing') assert.equal(after.turnId, nextActive(after, turnId))
    }
    if (!retried.has(action.type) || after.phase === 'finished') {
      retried.add(action.type)
      await actor.ws.send(action)
      const replay = await actor.ws.state()
      assert.equal(replay.step, after.step)
      assert.equal(replay.turnStartedAt, after.turnStartedAt)
      assert.deepEqual(replay.players, after.players)
    }
    state = after
  }
  assert.equal(state.phase, 'finished')
  const ranking = [...state.players].sort((a, b) => a.place - b.place)
  assert.equal(state.winnerId, ranking[0].id)
  ranking.forEach((p, i) => {
    assert.equal(p.place, i + 1)
    assert.equal(p.points, players.length - p.place)
    assert.equal(p.total, p.points)
  })
  console.log('Passed 53-card deal, manual sevens, private views, replay, reconnect and rankings. Gifts checked:', gifts)

  // The host enables automatic sevens for the rematch.
  await first.ws.reject({ type: 'settings', settings: defaults })
  await host.send({ type: 'settings', settings: defaults })
  const updated = await sync(r => r.settings.autoSevens)
  assert.deepEqual(updated.settings, defaults)
  assert.deepEqual(updated.players, state.players)

  // Everyone must vote, even when there are enough yes votes.
  const staying = ranking.slice(0, 3).map(p => seat(p.id))
  const vote = yes => ({ type: 'vote', yes, round: state.round })
  const leaving = players.filter(p => !staying.includes(p))
  const last = leaving.at(-1)
  for (const p of players) if (p !== last) await p.ws.send(vote(staying.includes(p)))
  const waiting = await board.state(r => r.players.filter(p => p.vote !== null).length === players.length - 1)
  assert.equal(waiting.countdownEndsAt, null)
  await last.ws.send(vote(true))
  const initial = await board.state(r => r.phase === 'finished' && r.countdownEndsAt)
  // A late settings change preserves the votes and restarts the countdown.
  const settings = { mode: 'bluff', autoSevens: true }
  await sleep(120)
  await host.send({ type: 'settings', settings })
  const changed = await sync(r => r.settings.mode === 'bluff')
  assert.deepEqual(changed.settings, settings)
  assert.deepEqual(changed.players, initial.players)
  assert.ok(changed.countdownEndsAt > initial.countdownEndsAt)
  await sleep(120)
  await last.ws.send(vote(false))
  const votes = await board.state(r => r.countdownEndsAt > changed.countdownEndsAt)
  const returning = votes.players.filter(p => p.vote).map(p => p.id)
  assert.deepEqual([...returning].sort(), staying.map(p => p.id).sort())
  await Promise.all(leaving.map(p => p.ws.satOut()))
  players.splice(0, players.length, ...staying)
  const shuffle = await sync(r => r.round === state.round + 1)
  const order = shuffle.players.map(p => p.id)
  assert.equal(shuffle.phase, 'shuffling')
  assert.deepEqual(shuffle.shuffleFrom, returning)
  assert.deepEqual([...order].sort(), [...returning].sort())
  assert.equal(order.length, 3)
  assert.equal(order.filter((id, i) => id === returning[i]).length, 1)
  // Every player now follows their former clockwise neighbor.
  assert.ok(order.every((id, i) => order[(i + 1) % 3] === returning[(returning.indexOf(id) + 2) % 3]))
  assert.equal(shuffle.starterId, state.winnerId)
  assert.equal(shuffle.turnId, null)
  assert.equal(shuffle.turnStartedAt, 0)
  assert.ok(shuffle.countdownEndsAt >= votes.countdownEndsAt + 4600)
  assert.ok(isDeepStrictEqual(await request('/' + code), shuffle))
  await host.reject({ type: 'settings', settings: defaults })
  await staying[0].ws.reject(vote(false))
  const next = await sync(r => r.phase === 'playing')
  assert.equal(next.round, shuffle.round)
  assert.deepEqual(next.players.map(p => p.id), order)
  assert.ok(next.turnStartedAt >= shuffle.countdownEndsAt)
  assert.equal(next.countdownEndsAt, null)
  assert.deepEqual(next.settings, settings)
  assert.equal(next.phase, 'playing')
  assert.equal(next.starterId, state.winnerId)
  assert.equal(next.turnId, state.winnerId)
  assert.equal(next.players.length, 3)
  assert.equal(next.plays.length, 4)
  for (const [i, p] of staying.entries()) {
    const index = next.players.findIndex(v => v.id === p.id)
    const starter = next.players.findIndex(v => v.id === next.starterId)
    const clockwise = (index + next.players.length - starter) % next.players.length
    assert.equal(p.me.hand.length + next.plays.filter(c => c.playerId === p.id).length, [18, 18, 17][clockwise])
    assert.equal(next.players.find(v => v.id === p.id).total, ranking[i].total)
  }
  console.log('Passed voting, countdown reset, sit-outs, seat shuffle, auto sevens and winner-first redeal')
  await checkBluffRound(next, players, sync)
}

async function checkBluffRound(initial, players, sync) {
  let state = initial
  let checked = false
  const bluffers = new Set()
  // Pass a distant ace or king around the table and give it again from
  // its original seat. Allow mandatory plays between bluffs.
  let passes = 0
  let circulate
  for (let actions = 0; state.phase === 'playing'; actions++) {
    assert.ok(actions < 300, 'Bluff round stalled')
    const { request, turnId, step, round } = state
    for (const p of players) {
      const turn = !request && turnId === p.id
      const locked = turn && p.me.moves.length > 0 && bluffers.has(p.id)
      assert.equal(p.me.bluffLocked, locked)
      assert.equal(p.me.canAsk, turn && !locked)
    }
    const actor = players.find(p => p.id === (request?.giverId ?? turnId))
    const { moves, bluffLocked, canAsk } = actor.me
    if (!request && !circulate) {
      const next = players.find(p => p.id === nextActive(state, turnId))
      circulate = next.me.hand.find(card => {
        if (!/^[AK]/.test(card)) return false
        const edge = (card[0] === 'A' ? '6' : '8') + card[1]
        return !state.plays.some(p => p.slot === edge)
      })
    }
    const testingRepeat = circulate && passes <= players.length
    let action
    if (request) {
      const card = await chooseGift(actor, state, testingRepeat ? circulate : undefined)
      if (card === circulate) passes++
      action = { type: 'give', card }
    } else if ((testingRepeat && canAsk) || !moves.length) {
      if (moves.length) bluffers.add(turnId)
      else bluffers.delete(turnId)
      action = { type: 'ask' }
    } else {
      if (bluffLocked && !checked) {
        await actor.ws.reject({ type: 'ask', round, step })
        checked = true
      }
      bluffers.delete(turnId)
      const away = testingRepeat && moves.find(move => move.every(c => c.at(-1) !== circulate.at(-1)))
      action = { type: 'play', cards: away || moves[0] }
    }
    await actor.ws.send({ ...action, step, round })
    const next = await sync(r => r.step > step)
    assert.equal(next.step, step + 1)
    if (action.type === 'ask') {
      assert.deepEqual(next.request, { askerId: turnId, giverId: nextActive(state, turnId) })
    } else {
      if (request) assert.deepEqual(next.lastGift, request)
      if (next.phase === 'playing') assert.equal(next.turnId, nextActive(next, turnId))
    }
    state = next
  }
  assert.ok(checked, 'Did not verify consecutive bluff rejection')
  assert.ok(passes > players.length, 'Did not verify a legal repeat gift')
  assert.equal(state.phase, 'finished')
  for (const result of state.players) {
    const before = initial.players.find(p => p.id === result.id)
    assert.equal(result.total, before.total + players.length - result.place)
  }
  console.log('Passed bluff rematch, repeat gifts, private lockout, consecutive bluff rejection and scoring')
}

async function checkOpenLobby() {
  const { code, hostToken, host, players: [a, b] } = await lobby(null)
  const open = await host.state(r => r.players.every(p => p.ready))
  assert.equal(open.phase, 'lobby')
  const change = { type: 'settings', settings: { mode: 'bluff', autoSevens: false } }
  await a.ws.reject(change)
  await host.reject({ type: 'settings', settings: { mode: 'bogus', autoSevens: true } })
  await a.ws.reject({ type: 'lock', locked: true })
  await host.send({ type: 'transfer', playerId: a.id })
  await a.ws.state(r => r.isHost)
  const revoked = await host.state(r => !r.isHost)
  assert.equal(revoked.hostPlayerId, a.id)
  assert.equal((await connect(code, { hostToken }).state()).isHost, false)
  await host.reject(change)
  await a.ws.send(change)
  for (const client of [a.ws, b.ws, host]) {
    assert.deepEqual((await client.state(r => r.settings.mode === 'bluff')).settings, change.settings)
  }
  assert.deepEqual((await request('/' + code)).settings, change.settings)
  await a.ws.send({ type: 'lock', locked: true })
  await host.state(r => r.phase === 'countdown')
  b.ws.close()
  await host.state(r => r.phase === 'lobby' && !r.players[1].connected && !r.players[1].ready)
  await a.ws.send({ type: 'remove', playerId: b.id })
  await host.state(r => r.players.length === 2)
  await a.ws.reject({ type: 'lock', locked: true })
  const removed = await fetch(`${base.href}/${code}/avatar/${b.id}`, { signal: AbortSignal.timeout(8000) })
  assert.equal(removed.status, 404)
  console.log('Passed open seating, host transfer, settings sync, lock and countdown cancellation')
}

try {
  await checkGame()
  console.log('Ineligible gift attempts rejected by the server:', rejectedGifts)
  await checkOpenLobby()
} finally {
  for (const socket of sockets) socket.close()
}
