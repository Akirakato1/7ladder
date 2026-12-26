import { expect, test } from '@playwright/test'
import { COUNTDOWN_MS } from '../shared/protocol'
import { authenticate, command, createRoom, join, PUBLIC, reconcile, view } from '../server/room'
import { SLIDE_MS, STAGGER_MS } from '../src/table/layout'

test.use({ userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 TV Safari/537.36' })

test('TV slides four auto-sevens once and layers subsequent cards around them', async ({page}) => {
  const now = Date.now()
  const room = createRoom('TEST', 3, now)
  const seats = ['Hana', 'Ren', 'Sora'].map(name => join(room, name))
  const online = new Set(seats.map(s => s.playerId))
  for (const seat of seats) {
    const session = authenticate(room, {type: 'hello', playerToken: seat.playerToken})
    command(room, session, {type: 'ready', ready: true}, online)
  }
  reconcile(room, online, now)
  let state = view(room, PUBLIC, online)
  let sync = () => {}
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    sync = () => socket.send(JSON.stringify({type: 'state', room: state, now: Date.now()}))
    socket.onMessage(sync)
  })
  await page.setViewportSize({width: 1920, height: 1080})
  await page.goto('/board/TEST')
  await expect(page.getByRole('timer')).toContainText('Dealing in')
  const slides = await page.evaluateHandle(() => {
    const motions: [number, number][] = []
    const animate = Element.prototype.animate
    Element.prototype.animate = function(frames, options) {
      if (this instanceof HTMLCanvasElement && typeof options === 'object') {
        motions.push([Number(options.duration), Number(options.delay)])
      }
      return animate.call(this, frames, options)
    }
    return motions
  })
  reconcile(room, online, now + COUNTDOWN_MS)
  state = view(room, PUBLIC, online)
  sync()
  const cards = page.locator('.flat-cards canvas')
  await expect(cards).toHaveCount(4)
  expect(await slides.jsonValue()).toEqual([0,1,2,3].map(i => [SLIDE_MS, i * STAGGER_MS]))
  const seven = await page.locator('[data-tile="7S"]').elementHandle()
  for (const card of ['6S','8S']) {
    state.plays.push({card, slot: card, playerId: seats[0].playerId})
    state.step++
    sync()
    await expect(cards).toHaveCount(state.plays.length)
  }
  await page.evaluate(() => Promise.all(document.querySelector('.flat-cards')!
    .getAnimations({subtree:true}).map(effect => effect.finished)))
  await page.setViewportSize({width: 1280, height: 720})
  await expect(page.locator('.last-play .card-mark')).toHaveAttribute('data-ink','black')
  await expect(page.locator('.last-play .card-mark')).toHaveAccessibleName('8 of spades')
  expect(await seven!.evaluate(node => node === document.querySelector('[data-tile="7S"]'))).toBe(true)
  expect(await cards.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-tile')).filter(c => c?.endsWith('S'))))
    .toEqual(['6S','7S','8S'])
  expect(await slides.jsonValue()).toHaveLength(6)
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.includes('tableScene')))).toBe(false)
  if (process.env.PREVIEW) await page.screenshot({path:'.tmp/tv-auto.png'})
})
