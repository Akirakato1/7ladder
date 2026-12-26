import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { GameRoom } from '../server/game-room'
import { createRoom, join, reconcile, type Room } from '../server/room'
import { COUNTDOWN_MS, SEAT_SHUFFLE_MS, type ServerMessage } from '../shared/protocol'
import { photo } from './photo-fixture.mjs'

const start = 1_700_000_000_000
const hour = 60 * 60 * 1000

// Exercise the Durable Object handlers without a real clock or network.
Object.assign(globalThis, { WebSocketRequestResponsePair: class {} })

class Socket {
  readyState: number = WebSocket.OPEN
  attachment: unknown = { session: null, connectedAt: Date.now(), windowStart: Date.now(), messages: 0 }
  messages: ServerMessage[] = []
  code?: number
  deserializeAttachment() { return structuredClone(this.attachment) }
  serializeAttachment(value: unknown) { this.attachment = structuredClone(value) }
  send(text: string) { this.messages.push(JSON.parse(text)) }
  close(code?: number) { this.readyState = WebSocket.CLOSED; this.code = code }
}

function fixture(t: TestContext, saved?: Room) {
  let now = start
  t.mock.method(Date, 'now', () => now)
  const sockets: Socket[] = []
  const values = new Map<string, unknown>()
  const kv = {
    get(key: string) { return structuredClone(values.get(key)) },
    put(key: string, data: unknown) { values.set(key, structuredClone(data)) },
    delete(key: string) { values.delete(key) },
  }
  if (saved) kv.put('room', saved)
  let deadline = saved?.countdownEndsAt ?? saved?.expiresAt
  const ctx = {
    getWebSockets: () => sockets.filter(s => s.readyState === WebSocket.OPEN),
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile: (fn: () => Promise<void>) => fn(),
    storage: {
      kv,
      async setAlarm(at: number) { deadline = at },
      async deleteAll() { values.clear() },
    },
  }
  let game = new GameRoom(ctx as never)
  const message = (socket: Socket, packet: unknown) =>
    game.webSocketMessage(socket as never, typeof packet === 'string' ? packet : JSON.stringify(packet))
  return {
    at: (timestamp: number) => { now = timestamp },
    saved: () => kv.get('room') as Room,
    deadline: () => deadline,
    values,
    message,
    async connect(tokens: { playerToken?: string; hostToken?: string } = {}) {
      const socket = new Socket()
      sockets.push(socket)
      await message(socket, { type: 'hello', ...tokens })
      return socket
    },
    close: (socket: Socket) => game.webSocketClose(socket as never),
    fetch: (path: string, body?: unknown) => game.fetch(new Request('https://room' + path,
      body ? { method: 'POST', body: JSON.stringify(body) } : undefined)),
    wake: () => { game = new GameRoom(ctx as never) },
    alarm: () => game.alarm(),
  }
}

test('only successful changes refresh the hour, and idle cleanup closes all screens and deletes photos', async t => {
  const f = fixture(t)
  const created = await f.fetch('/create', { code: 'KJHP', seats: 3 })
  const { hostToken } = await created.json<{ hostToken: string }>()
  assert.equal(f.deadline(), start + hour)
  f.at(start + 1000)
  const joined = await f.fetch('/join', { name: 'Ada', avatar: photo })
  const { playerToken } = await joined.json<{ playerToken: string }>()
  assert.equal(f.deadline(), start + hour + 1000)
  const host = await f.connect({ hostToken })
  const player = await f.connect({ playerToken })
  f.at(start + 2000)
  await f.message(host, { type: 'settings', settings: { mode: 'bluff' } })
  assert.equal(f.deadline(), start + hour + 2000)
  f.at(start + 3000)
  await f.message(player, { type: 'ready', ready: true })
  const expiry = start + hour + 3000
  assert.equal(f.deadline(), expiry)

  // An obsolete alarm fires after the latest valid action.
  f.at(start + hour)
  await f.alarm()
  assert.equal(f.deadline(), expiry)
  f.wake()
  const board = await f.connect()
  const refreshed = await f.connect({ playerToken })
  await f.message(board, { type: 'ping' })
  await f.message(board, { type: 'ready', ready: false })
  await f.message(board, '{bad')
  await f.message(host, { type: 'settings', settings: { mode: 'bluff' } })
  await f.message(refreshed, { type: 'ready', ready: true })
  assert.equal((await f.fetch('/join', { name: 'Ada' })).status, 400)
  assert.equal((await f.fetch('/')).status, 200)
  const avatar = f.saved().players[0].avatar
  assert.equal((await f.fetch(avatar)).status, 200)
  assert.ok(f.values.has(avatar))
  assert.equal(f.saved().expiresAt, expiry)
  assert.equal(f.deadline(), expiry)
  f.at(expiry)
  assert.equal((await f.fetch('/')).status, 404)
  assert.equal((await f.fetch(avatar)).status, 404)
  assert.equal((await f.fetch('/join', { name: 'Bo' })).status, 404)
  await f.message(refreshed, { type: 'ready', ready: false })
  assert.equal(refreshed.code, 4004)
  assert.equal(f.saved().expiresAt, expiry)
  await f.alarm()
  for (const socket of [host, board, player, refreshed]) {
    assert.deepEqual(socket.messages.at(-1), { type: 'expired' })
    assert.equal(socket.code, 4004)
  }
  assert.equal(f.values.size, 0)
})

test('a ready player disconnecting before or at expiry cannot renew the room', async t => {
  const room = createRoom('KJHP', 3, start)
  const a = join(room, 'Ada')
  const b = join(room, 'Bo')
  const f = fixture(t, room)
  const ada = await f.connect(a)
  const bo = await f.connect(b)
  for (const player of [ada, bo]) await f.message(player, { type: 'ready', ready: true })
  f.at(start + hour - 1)
  await f.close(ada)
  assert.equal(f.saved().players[0].ready, false)
  assert.equal(f.saved().expiresAt, start + hour)
  f.at(start + hour)
  await f.close(bo)
  assert.equal(f.saved().expiresAt, start + hour)
  await f.alarm()
  assert.equal(f.values.size, 0)
})

test('rematch and shuffling alarms preserve inactivity, then a real play or request renews once', async t => {
  const room = createRoom('KJHP', 4, start)
  const seats = ['Ada', 'Bo', 'Cal', 'Dan'].map(name => join(room, name))
  room.phase = 'finished'
  room.round = 1
  room.players.forEach((player, i) => { player.vote = i !== 3 })
  reconcile(room, new Set(), start)
  const f = fixture(t, room)
  const players = []
  for (const seat of seats) players.push(await f.connect(seat))
  const shuffleEnd = start + COUNTDOWN_MS + SEAT_SHUFFLE_MS
  f.at(start + COUNTDOWN_MS)
  await f.alarm()
  assert.equal(f.saved().phase, 'shuffling')
  assert.equal(players[3].code, 4005)
  assert.equal(f.deadline(), shuffleEnd)
  assert.equal(f.saved().expiresAt, start + hour)
  f.wake()
  f.at(shuffleEnd)
  // A delayed vote reaches the room just before the shuffle alarm runs.
  await f.message(players[0], { type: 'vote', yes: false, round: 1 })
  await f.alarm()
  assert.equal(f.saved().phase, 'playing')
  assert.equal(f.saved().round, 2)
  assert.equal(f.deadline(), start + hour)
  const state = players[0].messages.at(-1)
  assert.ok(state?.type === 'state' && state.room.me)
  const cards = state.room.me.moves[0]
  const action = { type: cards ? 'play' : 'ask', cards, round: 2, step: state.room.step }
  f.at(shuffleEnd + 1000)
  await f.message(players[0], action)
  assert.equal(f.deadline(), shuffleEnd + 1000 + hour)
  f.at(shuffleEnd + 2000)
  await f.message(players[0], action)
  assert.equal(f.saved().expiresAt, shuffleEnd + 1000 + hour)
})

for (const age of [hour / 2, 23.5 * hour]) {
  test('legacy deadline uses the original activity time after ' + age / hour + ' hours idle', async t => {
    const room = createRoom('KJHP', 3, start - age)
    room.expiresAt = start - age + 24 * hour
    Reflect.deleteProperty(room, 'idleTTL')
    const f = fixture(t, room)
    const expiry = start - age + hour
    assert.equal(f.saved().expiresAt, expiry)
    assert.equal(f.deadline(), expiry)
    f.wake()
    assert.equal(f.saved().expiresAt, expiry)
    assert.equal((await f.fetch('/')).status, expiry > start ? 200 : 404)
    f.at(Math.max(start, expiry))
    await f.alarm()
    assert.equal(f.values.size, 0)
  })
}
