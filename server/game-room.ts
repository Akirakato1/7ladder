import type { ClientMessage, ServerMessage } from '../shared/protocol'
import {
  authenticate, champions, command, createRoom, IDLE_TTL, join, PUBLIC, reconcile, restoreRoom, RoomError, view,
  type Room, type Session,
} from './room'
import { json } from './response'

interface Attachment {
  session: Session | null
  connectedAt: number
  windowStart: number
  messages: number
}

const HELLO_TIMEOUT = 15_000
const LEGACY_IDLE_TTL = 24 * 60 * 60 * 1000

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

function disconnect(socket: WebSocket, reason: 'expired' | 'removed' | 'satOut') {
  send(socket, { type: reason })
  socket.close(reason === 'expired' ? 4004 : reason === 'satOut' ? 4005 : 4003, reason)
}

function attachment(socket: WebSocket): Attachment {
  return socket.deserializeAttachment()
}

function parseMessage(raw: string | ArrayBuffer): ClientMessage {
  if (typeof raw === 'string' && raw.length <= 1024) {
    try {
      const value = JSON.parse(raw)
      // Each command handler validates the fields it uses before mutation.
      if (typeof value?.type === 'string') return value
    } catch { /* malformed JSON */ }
  }
  throw new RoomError('Invalid message.')
}

export class GameRoom implements DurableObject {
  private room?: Room
  private readonly ctx: DurableObjectState

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx
    const stored = ctx.storage.kv.get<Room>('room')
    if (stored) {
      const legacy = stored.turnStartedAt === undefined || stored.pastPlayers === undefined ||
        stored.settings === undefined || (stored.game != null && ('given' in stored.game || stored.game.bluffLocks === undefined))
      const deadline = stored.countdownEndsAt
      // Recompute from the last activity, not the time the room wakes up.
      const expiry = stored.expiresAt
      if (stored.idleTTL !== IDLE_TTL) {
        stored.expiresAt = expiry - (stored.idleTTL ?? LEGACY_IDLE_TTL) + IDLE_TTL
        stored.idleTTL = IDLE_TTL
      }
      this.room = restoreRoom(stored)
      const reschedule = deadline !== stored.countdownEndsAt || expiry !== stored.expiresAt
      if (legacy || reschedule) ctx.storage.kv.put('room', this.room)
      if (reschedule) void ctx.blockConcurrencyWhile(() => this.schedule(stored))
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'))
  }

  private online() {
    const ids = new Set<string>()
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue
      const id = attachment(ws).session?.playerId
      if (id) ids.add(id)
    }
    return ids
  }

  private async schedule(room: Room) {
    // One alarm covers countdown, abandoned handshakes and room cleanup.
    let due = Math.min(room.expiresAt, room.countdownEndsAt ?? Infinity)
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue
      const info = attachment(ws)
      if (!info.session) due = Math.min(due, info.connectedAt + HELLO_TIMEOUT)
    }
    await this.ctx.storage.setAlarm(due)
  }

  private async update(room: Room, save: boolean, previousSeats = room.players) {
    const now = Date.now()
    const online = this.online()
    const round = room.round
    if (save) {
      reconcile(room, online, now)
      // Portraits are separate KV records, avoiding a full photo rewrite on
      // every action. Preserve portraits for the final scores until expiry.
      for (const p of previousSeats) {
        if (p.avatar.startsWith('/') && !room.players.includes(p) && !room.pastPlayers.some(s => s.id === p.id)) {
          this.ctx.storage.kv.delete(p.avatar)
        }
      }
      this.ctx.storage.kv.put('room', room)
    }
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue
      const session = attachment(ws).session
      if (!session) continue
      if (session.playerId && !room.players.some(p => p.id === session.playerId)) {
        disconnect(ws, room.round !== round ? 'satOut' : 'removed')
      } else {
        send(ws, { type: 'state', room: view(room, session, online), now })
      }
    }
    if (save) await this.schedule(room)
  }

  async fetch(request: Request) {
    const path = new URL(request.url).pathname
    try {
      // Only the outer worker can call the internal create and join routes.
      // Read the body *before* checking the room so awaits cannot race claims.
      if (path === '/create') {
        const { code, seats, settings } = await request.json<{ code: string; seats: unknown; settings?: unknown }>()
        if (this.room) return json({ error: 'Code taken.' }, 409)
        const room = this.room = createRoom(code, seats, Date.now(), settings)
        await this.update(room, true)
        return json({ code, hostToken: room.hostToken }, 201)
      }
      const body = path === '/join' ? await request.json<{ name: unknown; avatar?: unknown }>() : null
      const room = this.room
      if (path.endsWith('/ws')) {
        const [client, server] = Object.values(new WebSocketPair())
        if (!room || room.expiresAt <= Date.now()) {
          server.accept()
          disconnect(server, 'expired')
        } else {
          if (this.ctx.getWebSockets().length >= 64) return json({ error: 'Room connection limit reached.' }, 429)
          this.ctx.acceptWebSocket(server)
          const now = Date.now()
          server.serializeAttachment({ session: null, connectedAt: now, messages: 0, windowStart: now } satisfies Attachment)
          await this.schedule(room)
        }
        return new Response(null, { status: 101, webSocket: client })
      }
      if (!room || room.expiresAt <= Date.now()) return json({ error: 'Room not found or expired.' }, 404)
      if (path.includes('/avatar/')) {
        const visible = room.players.some(p => p.avatar === path) || champions(room).some(p => p.avatar === path)
        const photo = visible && this.ctx.storage.kv.get<Uint8Array>(path)
        if (!photo) return json({ error: 'Avatar not found.' }, 404)
        return new Response(photo, { headers: {
          'content-type': 'image/jpeg',
          'cache-control': 'private, max-age=3600, immutable',
          'cross-origin-resource-policy': 'same-origin',
          'x-content-type-options': 'nosniff',
        } })
      }
      if (body) {
        const { photo, ...seat } = join(room, body.name, body.avatar)
        if (photo) this.ctx.storage.kv.put(room.players[room.players.length - 1].avatar, photo)
        room.expiresAt = Date.now() + IDLE_TTL
        await this.update(room, true)
        return json(seat, 201)
      }
      return json(view(room, PUBLIC, this.online()))
    } catch (error) {
      if (error instanceof RoomError) return json({ error: error.message }, 400)
      throw error
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const room = this.room
    const now = Date.now()
    if (!room || room.expiresAt <= now) return disconnect(ws, 'expired')
    const info = attachment(ws)
    if (now - info.windowStart >= 2000) {
      info.windowStart = now
      info.messages = 0
    }
    if (++info.messages > 30) return ws.close(1008, 'Too many messages')
    ws.serializeAttachment(info)
    try {
      const msg = parseMessage(raw)
      if (msg.type === 'ping') return send(ws, { type: 'pong' })
      if (!info.session) {
        if (msg.type !== 'hello') throw new RoomError('Send hello first.')
        try {
          info.session = authenticate(room, msg)
        } catch (error) {
          if (error instanceof RoomError) return disconnect(ws, 'removed')
          throw error
        }
        ws.serializeAttachment(info)
        if (info.session.playerId) return this.update(room, false)
        return send(ws, { type: 'state', room: view(room, info.session, this.online()), now })
      }
      // A late packet must not change votes or settings while a due alarm is queued.
      if (room.countdownEndsAt !== null && now >= room.countdownEndsAt) {
        return this.update(room, true)
      }
      const previousSeats = [...room.players]
      const online = this.online()
      // Only actual host/player changes count as activity. Room data is
      // small and JSON-only, with uploaded photos kept separately.
      const before = JSON.stringify(room)
      command(room, info.session, msg, online, now)
      if (JSON.stringify(room) === before) {
        // Acknowledge retries on the same screens as the original action,
        // without rewriting storage or extending either deadline.
        return this.update(room, false)
      }
      room.expiresAt = now + IDLE_TTL
      await this.update(room, true, previousSeats)
    } catch (error) {
      if (error instanceof RoomError) return send(ws, { type: 'error', error: error.message })
      throw error
    }
  }

  async webSocketClose(ws: WebSocket) {
    ws.close()
    const room = this.room
    const id = attachment(ws).session?.playerId
    if (!room || room.expiresAt <= Date.now() || !id || this.online().has(id)) return
    const seat = room.players.find(player => player.id === id)
    if (seat) await this.update(room, seat.ready && !room.game)
  }

  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws)
  }

  async alarm() {
    const room = this.room
    if (!room) return
    const now = Date.now()
    if (now >= room.expiresAt) {
      for (const ws of this.ctx.getWebSockets()) disconnect(ws, 'expired')
      this.room = undefined
      await this.ctx.storage.deleteAll()
      return
    }
    for (const ws of this.ctx.getWebSockets()) {
      const info = attachment(ws)
      if (!info.session && now >= info.connectedAt + HELLO_TIMEOUT) ws.close(1008, 'Handshake timeout')
    }
    if (room.countdownEndsAt !== null && room.countdownEndsAt <= now) {
      await this.update(room, true)
    } else {
      await this.schedule(room)
    }
  }
}
