import { expect, test, type Page } from '@playwright/test'
import { authenticate, command, createRoom, join, PUBLIC, reconcile, view } from '../server/room'
import { COUNTDOWN_MS } from '../shared/protocol'
import regions from '../src/effects/regions.json' with { type: 'json' }

declare global {
  interface Window { boardSoundOffsets: number[] }
}

const alertMs = regions.giveAlert[0][0]
const receiveMs = regions.receive[0][0]

// Exercise the zero-interaction path explicitly. The second test suspends
// the context to also cover a TV that requires a remote key.
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

async function openBoard(page: Page, blocked = false) {
  const now = Date.now()
  const room = createRoom('TEST', 3, now)
  const seats = ['Aki', 'Ren', 'Mio'].map(name => join(room, name))
  const online = new Set(seats.map(s => s.playerId))
  const players = seats.map(s => authenticate(room, { type: 'hello', playerToken: s.playerToken }))
  for (const player of players) command(room, player, { type: 'ready', ready: true }, online)
  reconcile(room, online, now - COUNTDOWN_MS)
  reconcile(room, online, now)
  const game = room.game!
  const [a, b, c] = game.order
  // Both Aki and Ren can legitimately ask, even after Ren gives away 3♦.
  game.hands = { [a]: ['KD', 'AS'], [b]: ['3D', 'QH'], [c]: ['4H', 'QC'] }

  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.addInitScript(blocked => {
    // A mute stored by older clients must not silence a fresh board.
    localStorage.setItem('7ladder:muted', '1')
    if (blocked) {
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          void this.suspend()
        }
      }
    }
    window.boardSoundOffsets = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      window.boardSoundOffsets.push(Math.round((args[1] ?? 0) * 1000))
    }
  }, blocked)
  let sync = () => {}
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    sync = () => socket.send(JSON.stringify({ type: 'state', room: view(room, PUBLIC, online), now: Date.now() }))
    socket.onMessage(sync)
  })
  const bank = page.waitForResponse(response => response.url().endsWith('.wav'))
  await page.goto('/board/TEST')
  const response = await bank
  expect(response.ok()).toBe(true)
  await response.finished()
  await expect(page.locator('.seat.current')).toBeVisible()
  if (blocked) {
    await expect(page.getByRole('button', { name: 'Enable sounds' }).locator('span')).toBeVisible()
    await page.keyboard.press('Enter')
  }
  const mute = page.getByRole('button', { name: 'Mute sounds', exact: true })
  await expect(mute).toBeVisible()
  return {
    mute,
    sounds: () => page.evaluate(offsets => window.boardSoundOffsets.filter(ms => offsets.includes(ms)),
      [alertMs, receiveMs, regions.request[0][0]]),
    refresh: () => sync(),
    pause: (paused: boolean) => { room.paused = paused; sync() },
    ask: (index = 0) => {
      command(room, players[index], { type: 'ask', step: game.step, round: room.round }, online)
      sync()
    },
    give: () => {
      command(room, players[1], { type: 'give', card: '3D', step: game.step, round: room.round }, online)
      expect(view(room, PUBLIC, online).lastGift).toEqual({ askerId: a, giverId: b })
      sync()
    },
  }
}

test('the board sounds once per request and shows a private handoff only as it happens', async ({ page }) => {
  const board = await openBoard(page)
  const panel = page.locator('.board-handoff')
  board.ask()
  await expect(panel).toHaveAttribute('data-stage', 'waiting')
  await expect(panel.locator('.handoff-giver')).toContainText('Ren')
  await expect(panel.locator('.handoff-receiver')).toContainText('Aki')
  await expect(panel.locator('.handoff-card')).toBeVisible()
  await expect.poll(board.sounds).toEqual([alertMs])
  board.refresh()
  await expect(panel).toBeVisible()
  board.give()
  await expect(panel).toHaveAttribute('data-stage', 'sent')
  await expect(panel.locator('.handoff-card')).toBeVisible()
  await expect(panel).not.toContainText(/3♦|3D|3 of diamonds/i)
  await expect(panel.locator('[data-card], .card-mark, [aria-label="3 of diamonds" i]')).toHaveCount(0)
  board.refresh()
  await expect(panel).toBeHidden({ timeout: 3000 })
  expect(await board.sounds()).toEqual([alertMs, receiveMs])
  await page.reload()
  await expect(page.locator('.seat.current')).toContainText('Ren')
  await expect(panel).toBeHidden()
  expect(await board.sounds()).toEqual([])
})

test('a remote key enables a blocked TV, mute preserves visuals, and the latest request wins', async ({ page }) => {
  const board = await openBoard(page, true)
  const panel = page.locator('.board-handoff')
  await board.mute.click()
  board.ask()
  await expect(panel).toBeVisible()
  board.pause(true)
  await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible()
  await expect(panel).toBeHidden()
  board.pause(false)
  await expect(panel).toHaveAttribute('data-stage', 'waiting')
  board.give()
  await expect(panel).toHaveAttribute('data-stage', 'sent')
  board.ask(1)
  await expect(panel).toHaveAttribute('data-stage', 'waiting')
  await expect(panel.locator('.handoff-giver')).toContainText('Mio')
  await expect(panel.locator('.handoff-receiver')).toContainText('Ren')
  expect(await board.sounds()).toEqual([])
})
