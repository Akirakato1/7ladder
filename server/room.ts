import {
  COUNTDOWN_MS, DEFAULT_SETTINGS, MAX_NAME, MAX_SEATS, MIN_SEATS, SEAT_SHUFFLE_MS,
  type Champion, type ClientMessage, type RoomSettings, type RoomView,
} from '../shared/protocol'
import { AVATARS } from '../shared/avatar'
import { parseAvatar } from './avatar'
import { actions, deal, move, RuleError as RoomError, submitAllSevens, submitSeven, type Deal } from './rules'
import { shuffleSeats } from './seating'

interface Seat {
  id: string
  token: string
  name: string
  avatar: string
  ready: boolean
  total: number
  vote: boolean | null
}

export interface Room {
  code: string
  seats: number | null
  settings: RoomSettings
  locked: boolean
  paused: boolean
  players: Seat[]
  pastPlayers: Champion[]
  hostToken: string | null
  hostPlayerId: string | null
  phase: RoomView['phase']
  countdownEndsAt: number | null
  round: number
  turnStartedAt: number
  game: Deal | null
  shuffle?: { from: string[]; starterId: string }
  // Preserve the last played seats through any lobby changes or cancelled shuffle.
  lastSeats?: string[]
  previousWinner: string | null
  expiresAt: number
  idleTTL: number
}

export interface Session {
  playerId: string | null
  creator: boolean
}

export const PUBLIC: Session = { playerId: null, creator: false }
export const IDLE_TTL = 60 * 60 * 1000
export { RoomError }

function parseSettings(input: unknown, current?: RoomSettings): RoomSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.keys(input).length) {
    throw new RoomError('Invalid room settings.')
  }
  const value = { ...current, ...input }
  if (Object.keys(value).length !== 2 || (value.mode !== 'honest' && value.mode !== 'bluff') ||
    typeof value.autoSevens !== 'boolean') {
    throw new RoomError('Invalid room settings.')
  }
  return { mode: value.mode, autoSevens: value.autoSevens }
}

export function createRoom(code: string, seats: unknown, now: number, settings: unknown = DEFAULT_SETTINGS): Room {
  if (seats !== null && (typeof seats !== 'number' || !Number.isInteger(seats) ||
    seats < MIN_SEATS || seats > MAX_SEATS)) {
    throw new RoomError(`Choose an open room or ${MIN_SEATS} to ${MAX_SEATS} seats.`)
  }
  return {
    code, seats, settings: parseSettings(settings), locked: false, paused: false, players: [], pastPlayers: [],
    hostToken: crypto.randomUUID(), hostPlayerId: null,
    phase: 'lobby', countdownEndsAt: null, turnStartedAt: 0, round: 0, game: null, previousWinner: null,
    idleTTL: IDLE_TTL, expiresAt: now + IDLE_TTL,
  }
}

export function join(room: Room, input: unknown, avatarInput?: unknown) {
  if (room.phase !== 'lobby' || room.locked) throw new RoomError('This table is closed to new players.')
  if (room.players.length >= (room.seats ?? MAX_SEATS)) throw new RoomError('All seats are taken.')
  const name = typeof input === 'string' ? input.trim().normalize('NFC') : ''
  if (!name || name.length > MAX_NAME || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new RoomError('Enter a name between 1 and 20 characters.')
  }
  if (room.players.some(player => player.name.toLowerCase() === name.toLowerCase())) {
    throw new RoomError('That name is taken. Pick another name.')
  }
  const avatar = parseAvatar(avatarInput)
  const id = crypto.randomUUID()
  const seat: Seat = {
    id, token: crypto.randomUUID(), name, ready: false,
    avatar: typeof avatar === 'string' ? avatar : `/api/rooms/${room.code}/avatar/${id}`,
    total: 0, vote: null,
  }
  room.players.push(seat)
  return { playerId: seat.id, playerToken: seat.token, photo: typeof avatar === 'string' ? undefined : avatar }
}

export function authenticate(room: Room, hello: Extract<ClientMessage, { type: 'hello' }>): Session {
  const seat = room.players.find(player => player.token === hello.playerToken)
  if (hello.playerToken !== undefined && !seat) throw new RoomError('Seat unavailable.')
  return {
    playerId: seat?.id ?? null,
    creator: room.hostToken !== null && hello.hostToken === room.hostToken,
  }
}

// Permissions are checked on each action, including sockets open across a transfer.
function isHost(room: Room, session: Session) {
  return room.hostPlayerId !== null
    ? session.playerId === room.hostPlayerId
    : session.creator && room.hostToken !== null
}

// Sitting out revokes the seat. Keep only the public score and portrait
// so a player can still win on total points after leaving an earlier round.
function publicScore({ id, name, avatar, total }: Champion): Champion {
  return { id, name, avatar, total }
}

export function champions(room: Room): Champion[] {
  if (room.phase !== 'ended') return []
  const everyone = [...room.players, ...room.pastPlayers]
  const best = Math.max(...everyone.map(p => p.total))
  return everyone.filter(p => p.total === best).map(publicScore)
}

export function view(room: Room, session: Session, online: Set<string>): RoomView {
  const { code, seats, locked, phase, countdownEndsAt, hostPlayerId, round, game } = room
  const me = room.players.find(player => player.id === session.playerId)
  const gift = game?.gift
  const privateActions = me && game && !room.paused
    ? actions(game, me.id, room.settings.mode)
    : { moves: [], canAsk: false, bluffLocked: false }
  return {
    code, seats, settings: room.settings, locked, phase, countdownEndsAt, hostPlayerId, round, paused: room.paused ?? false,
    champions: champions(room),
    players: room.players.map(({ id, name, avatar, ready, vote, total }) => {
      const place = game ? game.places.indexOf(id) + 1 : 0
      return {
        id, name, avatar, ready, connected: online.has(id), count: game?.hands[id].length ?? 0,
        place: place || null, points: place ? room.players.length - place : 0, total, vote,
      }
    }),
    step: game?.step ?? 0,
    ...(room.shuffle && { shuffleFrom: room.shuffle.from }),
    starterId: room.shuffle?.starterId ?? game?.order[0] ?? null,
    turnId: game?.turnId ?? null,
    turnStartedAt: room.turnStartedAt,
    winnerId: game?.places[0] ?? null,
    plays: game?.plays ?? [],
    request: game?.request ?? null,
    bomb: game?.bomb ?? null,
    lastGift: gift && gift.step === game?.step ? { askerId: gift.askerId, giverId: gift.giverId } : null,
    me: me ? {
      id: me.id, hand: game?.hands[me.id] ?? [], ...privateActions,
      gift: gift && (gift.askerId === me.id || gift.giverId === me.id) ? gift : null,
    } : null,
    isHost: isHost(room, session),
  }
}

function beginRound(room: Room, rematch: boolean, now: number) {
  const previous = room.lastSeats ?? room.players.map(player => player.id)
  if (rematch) {
    for (const player of room.players) if (player.vote === false) room.pastPlayers.push(publicScore(player))
    room.players = room.players.filter(player => player.vote === true)
    if (room.seats !== null) room.seats = room.players.length
  }
  const from = room.players.map(player => player.id)
  // Pick the starter before moving any seats. If the winner sits out, use
  // the next returning player clockwise from them at the previous table.
  const first = Math.max(0, previous.indexOf(room.previousWinner ?? ''))
  const starterId = previous.slice(first).concat(previous.slice(0, first)).find(id => from.includes(id)) ?? from[0]
  if (room.hostPlayerId && !from.includes(room.hostPlayerId)) room.hostPlayerId = starterId
  for (const player of room.players) {
    player.ready = false
    player.vote = null
  }
  room.round++
  if (room.round === 1) return dealRound(room, starterId, now)

  // Commit the order exactly once, so a reconnect or a second board sees
  // the same animation. No cards or actions are available until it ends.
  room.players = shuffleSeats(previous, room.players)
  room.lastSeats = previous
  room.shuffle = { from, starterId }
  room.game = null
  room.phase = 'shuffling'
  room.turnStartedAt = 0
  room.countdownEndsAt = now + SEAT_SHUFFLE_MS
}

function dealRound(room: Room, starterId: string, now: number) {
  const ids = room.players.map(player => player.id)
  const first = ids.indexOf(starterId)
  const game = room.game = deal(ids.slice(first).concat(ids.slice(0, first)))
  delete room.shuffle
  delete room.lastSeats
  if (room.settings.autoSevens) {
    for (const player of room.players) submitAllSevens(game, player.id)
  }
  room.phase = game.turnId ? 'playing' : 'sevens'
  room.turnStartedAt = game.turnId ? now : 0
  room.countdownEndsAt = null
}

function backToLobby(room: Room) {
  if (room.shuffle) {
    // A cancelled animation is not a played round.
    const { from } = room.shuffle
    room.players.sort((a, b) => from.indexOf(a.id) - from.indexOf(b.id))
    room.round--
    delete room.shuffle
  }
  if (room.game) room.lastSeats = room.players.map(p => p.id)
  room.game = null
  room.paused = false
  room.phase = 'lobby'
  room.turnStartedAt = 0
  room.countdownEndsAt = null
  room.locked = false
  for (const player of room.players) {
    player.ready = false
    player.vote = null
  }
}

// Legacy rooms keep their credentials and scores. Don't discard players if
// there are too many seats. The host can adjust membership from the lobby.
export function restoreRoom(room: Room, now = Date.now()) {
  room.pastPlayers ??= []
  if (!room.settings) {
    // Old seats had individual switches. Keep manual tables manual, and
    // never submit or redeal cards while restoring a partially played hand.
    const seats: (Seat & { autoSevens?: boolean })[] = room.players
    const manual = room.phase === 'sevens' || (seats.length > 0 && seats.every(p => p.autoSevens === false))
    room.settings = { ...DEFAULT_SETTINGS, autoSevens: !manual }
    for (const seat of seats) delete seat.autoSevens
  }
  if (room.game) {
    room.game.bluffLocks ??= []
    // Discard obsolete per-seat gift history while keeping the latest receipt.
    if ('given' in room.game) delete room.game.given
  }
  // Previously a vote with too few yeses could leave a room stuck forever.
  // Start its grace period on recovery, without resetting an existing timer.
  if (room.phase === 'finished' && room.countdownEndsAt === null && room.expiresAt > now) {
    reconcile(room, new Set(), now)
  }
  if (room.turnStartedAt !== undefined) return room
  const practice = room.previousWinner === undefined
  room.previousWinner ??= null
  if (room.seats !== null) room.seats = Math.max(MIN_SEATS, Math.min(MAX_SEATS, room.seats))
  for (const player of room.players) {
    player.total ??= 0
    player.avatar ??= AVATARS[0]
  }
  room.turnStartedAt = room.phase === 'playing' && !room.paused ? now : 0
  if (practice || room.players.length > MAX_SEATS ||
    (room.players.length < MIN_SEATS && (room.locked || room.phase !== 'lobby'))) backToLobby(room)
  return room
}

// Called with current socket presence on joins, actions, disconnects and alarms.
// A stale alarm can never trigger a deal after a cancellation.
export function reconcile(room: Room, online: Set<string>, now: number) {
  if (room.phase === 'ended') return
  if (room.phase === 'shuffling') {
    if (room.shuffle && room.countdownEndsAt !== null && now >= room.countdownEndsAt) {
      dealRound(room, room.shuffle.starterId, now)
    }
    return
  }
  if (room.phase === 'finished') {
    const everyoneVoted = room.players.every(p => p.vote !== null)
    if (!everyoneVoted) {
      room.countdownEndsAt = null
    } else if (room.countdownEndsAt === null) {
      room.countdownEndsAt = now + COUNTDOWN_MS
    } else if (now >= room.countdownEndsAt) {
      // Both outcomes have the same grace period for changing a vote.
      if (room.players.filter(p => p.vote === true).length >= MIN_SEATS) {
        beginRound(room, true, now)
      } else {
        room.phase = 'ended'
        room.countdownEndsAt = null
      }
    }
    return
  }
  if (room.game) return
  for (const player of room.players) {
    if (!online.has(player.id)) player.ready = false
  }
  const full = room.seats === null ? room.locked : room.players.length === room.seats
  if (!full || room.players.length < MIN_SEATS || room.players.length > MAX_SEATS || !room.players.every(player => player.ready)) {
    room.phase = 'lobby'
    room.countdownEndsAt = null
  } else if (room.countdownEndsAt === null) {
    room.phase = 'countdown'
    room.countdownEndsAt = now + COUNTDOWN_MS
  } else if (now >= room.countdownEndsAt) {
    beginRound(room, false, now)
  }
}

export function command(room: Room, session: Session, msg: ClientMessage, online: Set<string>, now = Date.now()) {
  if (room.phase === 'ended') throw new RoomError('No active round.')
  const seat = room.players.find(player => player.id === session.playerId)
  const requireHost = () => {
    if (!isHost(room, session)) throw new RoomError('Only the host can do that.')
  }
  const requireLobby = () => {
    if (room.phase !== 'lobby' && room.phase !== 'countdown') throw new RoomError('Return to the lobby first.')
  }
  switch (msg.type) {
    case 'settings': {
      requireHost()
      if ((room.phase !== 'lobby' && room.phase !== 'countdown' && room.phase !== 'finished') ||
        (room.countdownEndsAt !== null && now >= room.countdownEndsAt)) {
        throw new RoomError('Settings are locked during play.')
      }
      const settings = parseSettings(msg.settings, room.settings)
      if (settings.mode === room.settings.mode && settings.autoSevens === room.settings.autoSevens) return
      room.settings = settings
      // Reconciliation starts a fresh countdown only if all ready or voted.
      room.countdownEndsAt = null
      return
    }
    case 'ready':
      requireLobby()
      if (!seat || typeof msg.ready !== 'boolean') throw new RoomError('Choose a seat first.')
      seat.ready = msg.ready
      return
    case 'lock':
      requireHost()
      requireLobby()
      if (room.seats !== null || typeof msg.locked !== 'boolean') throw new RoomError('Only open rooms can be locked.')
      if (msg.locked && (room.players.length < MIN_SEATS || room.players.length > MAX_SEATS)) {
        throw new RoomError(`Lock the lobby with ${MIN_SEATS} to ${MAX_SEATS} players.`)
      }
      room.locked = msg.locked
      return
    case 'remove':
    case 'leave': {
      requireLobby()
      if (msg.type === 'remove') requireHost()
      const id = msg.type === 'remove' ? msg.playerId : seat?.id
      const index = room.players.findIndex(player => player.id === id)
      if (index < 0) throw new RoomError('Seat unavailable.')
      if (room.hostPlayerId === id) throw new RoomError('Give another player host controls before leaving.')
      room.players.splice(index, 1)
      room.locked = false
      return
    }
    case 'transfer':
      requireHost()
      if (!room.players.some(player => player.id === msg.playerId) || !online.has(msg.playerId)) {
        throw new RoomError('Choose a connected player.')
      }
      room.hostPlayerId = msg.playerId
      room.hostToken = null
      return
    case 'pause':
      requireHost()
      if ((room.phase !== 'playing' && room.phase !== 'sevens') || typeof msg.paused !== 'boolean') throw new RoomError('No active round.')
      if (room.paused !== msg.paused) {
        room.paused = msg.paused
        room.turnStartedAt = !room.paused && room.phase === 'playing' ? now : 0
      }
      return
    case 'seven':
    case 'ask':
    case 'give':
    case 'play': {
      const game = room.game
      if (!seat || !game || msg.round !== room.round) {
        throw new RoomError('Check the latest turn.')
      }
      if (room.paused) throw new RoomError('The host has paused play.')
      const step = game.step
      if (msg.type === 'seven') submitSeven(game, seat.id, msg.card)
      else move(game, seat.id, msg, room.settings.mode)
      if (game.step === step) return // Retries must not restart the clock or score twice.
      room.turnStartedAt = game.turnId ? now : 0
      if (game.places.length === game.order.length) {
        room.phase = 'finished'
        room.previousWinner = game.places[0]
        for (const player of room.players) player.total += game.order.length - game.places.indexOf(player.id) - 1
      } else if (game.turnId) room.phase = 'playing'
      return
    }
    case 'vote': {
      if (!seat || room.phase !== 'finished' || msg.round !== room.round || typeof msg.yes !== 'boolean') {
        throw new RoomError('Vote after this round ends.')
      }
      if (seat.vote !== msg.yes) {
        seat.vote = msg.yes
        room.countdownEndsAt = null
      }
      return
    }
    case 'reset':
      requireHost()
      backToLobby(room)
      return
    default:
      throw new RoomError('Unknown action.')
  }
}
