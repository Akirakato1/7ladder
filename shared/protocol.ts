export const CODE_PATTERN = /^[A-HJ-NP-Z]{4}$/
export const MAX_NAME = 20
export const MIN_SEATS = 3
export const MAX_SEATS = 6
export const SUITS = ['S', 'H', 'C', 'D'] as const
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const
export const JOKER = 'JOKER'
export const COUNTDOWN_MS = 5000
export const SEAT_SHUFFLE_MS = 4600

export type GameMode = 'honest' | 'bluff'

export interface RoomSettings {
  mode: GameMode
  autoSevens: boolean
}

export const DEFAULT_SETTINGS: RoomSettings = { mode: 'honest', autoSevens: true }

export interface Placement {
  playerId: string
  card: string
  slot: string
}

export interface CardRequest {
  askerId: string
  giverId: string
}

export interface Gift extends CardRequest {
  card: string
  step: number
}

export interface PlayerView {
  id: string
  name: string
  // A preset slug, or the room-local route serving the photo.
  avatar: string
  connected: boolean
  ready: boolean
  count: number
  place: number | null
  points: number
  total: number
  vote: boolean | null
}

export type Champion = Pick<PlayerView, 'id' | 'name' | 'avatar' | 'total'>

export interface RoomView {
  code: string
  seats: number | null
  settings: RoomSettings
  locked: boolean
  paused: boolean
  phase: 'lobby' | 'countdown' | 'shuffling' | 'sevens' | 'playing' | 'finished' | 'ended'
  countdownEndsAt: number | null
  // During the shuffle, players already holds the new clockwise seating.
  shuffleFrom?: string[]
  players: PlayerView[]
  // Set only at the end of the session, including ties and earlier sit-outs.
  champions: Champion[]
  hostPlayerId: string | null
  round: number
  step: number
  starterId: string | null
  turnId: string | null
  turnStartedAt: number
  winnerId: string | null
  plays: Placement[]
  request: CardRequest | null
  bomb: string | null
  lastGift: CardRequest | null
  me: {
    id: string
    hand: string[]
    moves: string[][]
    canAsk: boolean
    bluffLocked: boolean
    gift: Gift | null
  } | null
  isHost: boolean
}

export type ClientMessage =
  | { type: 'hello'; hostToken?: string; playerToken?: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'settings'; settings: Partial<RoomSettings> }
  | { type: 'lock'; locked: boolean }
  | { type: 'remove'; playerId: string }
  | { type: 'transfer'; playerId: string }
  | { type: 'leave' }
  | { type: 'seven'; card: string; round: number }
  | { type: 'play'; cards: string[]; round: number; step: number }
  | { type: 'ask'; round: number; step: number }
  | { type: 'give'; card: string; round: number; step: number }
  | { type: 'vote'; yes: boolean; round: number }
  | { type: 'pause'; paused: boolean }
  | { type: 'reset' }
  | { type: 'ping' }

export type ServerMessage =
  | { type: 'state'; room: RoomView; now: number }
  | { type: 'error'; error: string }
  | { type: 'removed' }
  | { type: 'satOut' }
  | { type: 'expired' }
  | { type: 'pong' }
