import { JOKER, RANKS, SUITS, type CardRequest, type ClientMessage, type GameMode, type Gift, type Placement } from '../shared/protocol'

export class RuleError extends Error {}

export type Move = Extract<ClientMessage, { type: 'play' | 'ask' | 'give' }>

export interface Deal {
  // The first element is both first recipient and starting player.
  order: string[]
  hands: Record<string, string[]>
  plays: Placement[]
  turnId: string | null
  step: number
  request: CardRequest | null
  gift: Gift | null
  bomb: string | null
  // Server-only. Neither requests nor gifts record whether an ask was a bluff.
  bluffLocks: string[]
  places: string[]
  lastMove: { playerId: string; key: string } | null
}

export function shuffledDeck() {
  const deck = [...SUITS.flatMap(suit => RANKS.map(rank => rank + suit)), JOKER]
  // Rejection sampling keeps the choice uniform for every deck size.
  for (let i = deck.length; i > 1; i--) {
    const limit = 256 - (256 % i)
    let sample: number
    do { sample = crypto.getRandomValues(new Uint8Array(1))[0] } while (sample >= limit)
    const j = sample % i
    ;[deck[i - 1], deck[j]] = [deck[j], deck[i - 1]]
  }
  return deck
}

export function deal(order: string[], deck = shuffledDeck()): Deal {
  const hands: Record<string, string[]> = Object.fromEntries(order.map(id => [id, []]))
  deck.forEach((card, i) => hands[order[i % order.length]].push(card))
  return {
    order, hands, plays: [], turnId: null, step: 0,
    request: null, gift: null, bomb: null, bluffLocks: [], places: [], lastMove: null,
  }
}

function take(game: Deal, id: string, card: string) {
  const hand = game.hands[id]
  const index = hand.indexOf(card)
  if (index < 0) throw new RuleError('That card is not in your hand.')
  hand.splice(index, 1)
}

// Sevens can arrive concurrently, without a turn number. One physical seven
// can only be submitted once, including after reconnecting.
export function submitSeven(game: Deal, id: string, card: string) {
  if (typeof card !== 'string' || card.slice(0, -1) !== '7') throw new RuleError('Place a seven first.')
  if (game.plays.some(p => p.playerId === id && p.card === card)) return
  if (game.plays.length >= 4) throw new RuleError('All four sevens are already on the table.')
  take(game, id, card)
  game.plays.push({ playerId: id, slot: card, card })
  game.step++
  if (game.plays.length === 4) game.turnId = game.order[0]
}

export function submitAllSevens(game: Deal, id: string) {
  for (const card of game.hands[id].filter(c => c.startsWith('7'))) submitSeven(game, id, card)
}

interface Option {
  cards: string[]
  // The slot taken by the joker, derived from the connecting card.
  substitute?: string
}

// The giver's own turn hasn't started, but gift eligibility depends on the
// connections they could make on this same board.
function connections(game: Deal, id: string): Option[] {
  const hand = game.hands[id]
  const occupied = new Set(game.plays.map(p => p.slot))
  const moves: Option[] = []
  for (const suit of SUITS) {
    for (const direction of [-1, 1]) {
      // Walk from the seven towards A or K. Only the first gap is open.
      for (let i = 6 + direction; i >= 0 && i < RANKS.length; i += direction) {
        const slot = RANKS[i] + suit
        if (occupied.has(slot)) continue
        if (hand.includes(slot)) moves.push({ cards: [slot] })
        const next = RANKS[i + direction]
        if (hand.includes(JOKER) && next && hand.includes(next + suit)) {
          moves.push({ cards: [JOKER, next + suit], substitute: slot })
        }
        break
      }
    }
  }
  return moves
}

function protectedSingle(game: Deal, id: string) {
  if (game.hands[id].length <= 1) return
  // Joker pairs count as moves for bluffs, but never as playable singles.
  const singles = connections(game, id).filter(move => move.cards.length === 1)
  if (singles.length === 1) return singles[0].cards[0]
}

function askStatus(game: Deal, id: string, mode: GameMode, playable: boolean) {
  const turn = game.turnId === id && !game.request
  const bluffLocked = turn && playable && mode === 'bluff' && game.bluffLocks.includes(id)
  return { canAsk: turn && (!playable || (mode === 'bluff' && !bluffLocked)), bluffLocked }
}

export function actions(game: Deal, id: string, mode: GameMode = 'honest') {
  if (game.request?.giverId === id) {
    const keep = protectedSingle(game, id)
    const moves = game.hands[id].filter(card => card !== keep).map(card => [card])
    return { moves, canAsk: false, bluffLocked: false }
  }
  const moves = game.plays.length < 4
    ? game.hands[id].filter(card => card.startsWith('7')).map(card => [card])
    : !game.request && game.turnId === id ? connections(game, id).map(o => o.cards) : []
  return { moves, ...askStatus(game, id, mode, moves.length > 0) }
}

function nextActive(game: Deal, id: string) {
  const start = game.order.indexOf(id)
  for (let offset = 1; offset <= game.order.length; offset++) {
    const candidate = game.order[(start + offset) % game.order.length]
    if (game.hands[candidate].length) return candidate
  }
  throw new Error('A round must have at least one remaining hand.')
}

function advance(game: Deal, actor: string, gave: boolean) {
  if (!game.hands[actor].length) game.places.push(actor)
  if (game.places.length === game.order.length - 1) {
    game.places.push(nextActive(game, actor))
    game.turnId = null
  } else {
    game.turnId = gave && game.hands[actor].length ? actor : nextActive(game, actor)
  }
}

export function move(game: Deal, id: string, msg: Move, mode: GameMode = 'honest') {
  if (msg.type === 'play' && (!Array.isArray(msg.cards) || msg.cards.length < 1 || msg.cards.length > 2 ||
    !msg.cards.every(c => typeof c === 'string'))) throw new RuleError('Choose one card or a joker pair.')
  if (msg.type === 'give' && typeof msg.card !== 'string') throw new RuleError('Choose one card to give.')
  const key = JSON.stringify([msg.type, msg.step, msg.type === 'play' ? msg.cards : msg.type === 'give' ? msg.card : null])
  if (game.lastMove?.playerId === id && game.lastMove.key === key) return
  if (game.plays.length < 4) throw new RuleError('Wait for all four sevens.')
  if (msg.step !== game.step || !game.turnId) throw new RuleError('The turn has changed. Check the table.')

  if (msg.type === 'give') {
    if (game.request?.giverId !== id) throw new RuleError('No one has asked you for a card.')
    if (msg.card === protectedSingle(game, id)) throw new RuleError('You must keep your only playable single card.')
    take(game, id, msg.card)
    game.hands[game.request.askerId].push(msg.card)
    game.gift = { ...game.request, card: msg.card, step: game.step + 1 }
    game.request = null
    advance(game, id, true)
  } else {
    if (game.request) throw new RuleError('Wait for the requested card.')
    if (game.turnId !== id) throw new RuleError('Wait for your turn.')
    const legal = connections(game, id)
    if (msg.type === 'ask') {
      const { canAsk, bluffLocked } = askStatus(game, id, mode, legal.length > 0)
      if (bluffLocked) throw new RuleError('You cannot bluff twice in a row.')
      if (!canAsk) throw new RuleError('You have a connecting move.')
      game.request = { askerId: id, giverId: nextActive(game, id) }
    } else {
      const option = legal.find(o => o.cards.length === msg.cards.length && o.cards.every(card => msg.cards.includes(card)))
      if (!option) throw new RuleError('Connect to an open end in the same suit.')
      // Resolve the pair together. No client-supplied slot or suit is trusted.
      for (const card of option.cards) {
        take(game, id, card)
        const slot = card === JOKER ? option.substitute! : card
        if (card === JOKER) game.bomb = slot
        game.plays.push({ playerId: id, card, slot })
      }
      advance(game, id, false)
    }
    // Only the player's own successful turn updates the lock. Giving a
    // card, being skipped, or retrying an earlier request doesn't count.
    if (msg.type === 'ask' && legal.length) game.bluffLocks.push(id)
    else game.bluffLocks = game.bluffLocks.filter(playerId => playerId !== id)
  }
  game.lastMove = { playerId: id, key }
  game.step++
}
