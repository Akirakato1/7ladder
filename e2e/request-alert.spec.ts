import { expect, test, type Page } from '@playwright/test'
import { createRoom, join, PUBLIC, view } from '../server/room'
import regions from '../src/effects/regions.json' with { type: 'json' }
import type { CardRequest } from '../shared/protocol'

declare global {
  interface Window {
    requestProbe: { buzzes: number[][]; offsets: number[] }
  }
}

const buzz = [90, 70, 120]
const alerts = (page: Page) => page.evaluate(offset => ({
  buzzes: window.requestProbe.buzzes,
  doubleKnocks: window.requestProbe.offsets.filter(ms => ms === offset).length,
}), regions.giveAlert[0][0])
const vibrationSwitch = (page: Page) => page.getByRole('switch', { name: 'Vibrate on card requests' })

async function openHand(page: Page, support: 'enabled' | 'missing' | 'blocked' = 'enabled') {
  const room = createRoom('TEST', 3, Date.now())
  const [a, b, c] = ['Aki', 'Ren', 'Mio'].map(n => join(room, n).playerId)
  const state = view(room, PUBLIC, new Set([a, b, c]))
  state.phase = 'playing'
  state.round = 1
  state.turnId = a
  state.turnStartedAt = Date.now()
  state.plays = ['7S', '7H', '7C', '7D'].map(card => ({ card, slot: card, playerId: a }))
  state.players.forEach(p => { p.count = 2 })
  state.me = { id: b, hand: ['3D', '9H'], moves: [], canAsk: false, bluffLocked: false, gift: null }
  await page.setViewportSize({ width: 844, height: 390 })
  await page.addInitScript(({ id, support }) => {
    localStorage.setItem('7ladder:room:TEST', JSON.stringify({ playerToken: 'test', playerId: id }))
    window.requestProbe = { buzzes: [], offsets: [] }
    Object.defineProperty(navigator, 'vibrate', {
      value: support === 'missing' ? undefined : (pattern: number | number[]) => {
        if (support === 'blocked') throw new DOMException('Haptics blocked', 'NotAllowedError')
        if (pattern !== 0) window.requestProbe.buzzes.push(Array.isArray(pattern) ? pattern : [pattern])
        return true
      },
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.requestProbe.offsets.push(Math.round((args[1] ?? 0) * 1000))
      return start.apply(this, args)
    }
  }, { id: b, support })
  let sync = () => {}
  let connections = 0
  let disconnect: () => Promise<void>
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    connections++
    disconnect = () => socket.close()
    sync = () => socket.send(JSON.stringify({ type: 'state', room: state, now: Date.now() }))
    socket.onMessage(sync)
  })
  // A cold CDN fetch can exceed the game's stale-cue cutoff. Let the bank
  // preload before the first gesture, as it does in the actual lobby.
  const bank = page.waitForResponse(response => response.url().endsWith('.wav'))
  await page.goto('/play/TEST')
  const response = await bank
  expect(response.ok()).toBe(true)
  await response.finished()
  await page.getByRole('button', { name: 'Sort' }).click()
  await expect.poll(() => page.evaluate(() => window.requestProbe.offsets.length)).toBeGreaterThan(0)
  function advance(request: CardRequest | null) {
    state.step++
    state.request = request
    state.turnId = request?.askerId ?? b
    state.me!.moves = request?.giverId === b ? state.me!.hand.map(card => [card]) : []
    sync()
  }
  return {
    give: () => advance({ askerId: a, giverId: b }),
    wait: () => advance({ askerId: b, giverId: c }),
    observe: () => advance({ askerId: c, giverId: a }),
    turn: () => advance(null),
    refresh: (paused = false) => { state.paused = paused; sync() },
    reconnect: async () => {
      const count = connections
      await disconnect()
      await expect.poll(() => connections).toBeGreaterThan(count)
      await expect(page.getByText('Reconnecting…')).toHaveCount(0)
    },
  }
}

test('only the giver gets a double buzz and two knocks, once per request', async ({ page }) => {
  const hand = await openHand(page)
  hand.turn()
  await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible()
  hand.observe()
  await expect(page.getByRole('heading', { name: 'Card requested' })).toBeVisible()
  hand.wait()
  await expect(page.locator('[data-exchange="waiting"]')).toBeVisible()
  expect(await alerts(page)).toEqual({ buzzes: [], doubleKnocks: 0 })
  hand.give()
  await expect.poll(() => alerts(page)).toEqual({ buzzes: [buzz], doubleKnocks: 1 })
  await expect(page.getByRole('alert')).toContainText('Give a card')
  await expect(page.locator('.give-banner .exchange-name')).toHaveText('Aki')
  hand.refresh()
  await page.getByRole('button', { name: 'Show board' }).click()
  hand.refresh(true)
  await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible()
  hand.refresh()
  await expect(page.locator('[data-exchange="giving"]')).toBeVisible()
  await hand.reconnect()
  await page.getByRole('button', { name: 'Hide board' }).click()
  expect(await alerts(page)).toEqual({ buzzes: [buzz], doubleKnocks: 1 })
  hand.turn()
  await page.getByRole('button', { name: 'Room options' }).click()
  await page.getByRole('button', { name: 'Mute sounds' }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  hand.give()
  await expect.poll(() => alerts(page)).toEqual({ buzzes: [buzz, buzz], doubleKnocks: 1 })
})

test('a background request alerts on return only if still pending', async ({ page }) => {
  const hand = await openHand(page)
  const hide = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await hide(true)
  hand.give()
  await expect(page.locator('.give-banner')).toBeVisible()
  expect(await alerts(page)).toEqual({ buzzes: [], doubleKnocks: 0 })
  await hide(false)
  await expect.poll(() => alerts(page)).toEqual({ buzzes: [buzz], doubleKnocks: 1 })
  hand.turn()
  await expect(page.locator('.give-banner')).toHaveCount(0)
  await hide(true)
  hand.give()
  await expect(page.locator('.give-banner')).toBeVisible()
  hand.turn()
  await expect(page.locator('.give-banner')).toHaveCount(0)
  await hide(false)
  expect(await alerts(page)).toEqual({ buzzes: [buzz], doubleKnocks: 1 })
})

test('vibration opt-out persists independently of sound', async ({ page }) => {
  const hand = await openHand(page)
  const options = page.getByRole('button', { name: 'Room options' })
  await options.click()
  await expect(vibrationSwitch(page)).toBeChecked()
  await vibrationSwitch(page).click()
  await page.reload()
  await options.click()
  await expect(vibrationSwitch(page)).not.toBeChecked()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  hand.give()
  await expect.poll(() => alerts(page)).toEqual({ buzzes: [], doubleKnocks: 1 })
})

for (const support of ['missing', 'blocked'] as const) {
  test('the visual prompt and sound still work with ' + support + ' vibration', async ({ page }) => {
    const hand = await openHand(page, support)
    hand.give()
    await expect(page.locator('[data-exchange="giving"]')).toBeVisible()
    await expect.poll(() => alerts(page)).toEqual({ buzzes: [], doubleKnocks: 1 })
  })
}
