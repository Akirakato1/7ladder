import { test, expect, type Page } from '@playwright/test'

import type { RoomView, ServerMessage } from '../shared/protocol'
import { JOKER, RANKS, SUITS } from '../shared/protocol'
import { authenticate, command, createRoom, join, reconcile, view } from '../server/room'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const autoSevens = (p: Page) => p.getByRole('switch', { name: 'Auto-play sevens' })
const expectNoScroll = async (p: Page) => {
  await expect.poll(() => p.evaluate(() => {
    const root = document.documentElement
    return [root.scrollWidth - innerWidth, root.scrollHeight - innerHeight]
  })).toEqual([0, 0])
}
// Drive actual touch events through Chromium so touch-action and pointer
// capture are exercised, including when a finger leaves the card.
const swipe = async (page: Page, x: number, y: number, toX: number, toY: number) => {
  const touch = await page.context().newCDPSession(page)
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 4; i++) {
      const point = { x: x + (toX - x) * i / 4, y: y + (toY - y) * i / 4 }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await touch.detach()
  }
}
const shot = async (p: Page, name: string) => {
  if (process.env.PREVIEW) {
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: '.tmp/' + name + '.png', fullPage: true, animations: 'disabled' })
  }
}

test('four private hands and two boards stay in sync through voting and rematches', async ({ browser, page }) => {
  const crashes: string[] = []
  const alice = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const ben = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true })
  const cora = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const dan = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const people = [alice, ben, cora, dan]
  const viewer = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await viewer.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, element, args) {
        return args[0] === 'webgl2' ? null : Reflect.apply(target, element, args)
      },
    })
  })
  test.setTimeout(process.env.ROOMS_ORIGIN ? 230_000 : 155_000)
  // Each player bot sees only the snapshot their own browser received.
  const states = new Map<Page, RoomView>()
  for (const p of [page, ...people, viewer]) {
    p.on('pageerror', e => { crashes.push(e.message); console.error(p.url(), e.stack) })
    p.on('websocket', socket => socket.on('framereceived', ({payload}) => {
      const msg: ServerMessage = JSON.parse(payload.toString())
      if (msg.type === 'state') states.set(p, msg.room)
    }))
  }
  const state = (p: Page) => states.get(p)!
  const card = (p: Page, id: string) => p.locator('.hand-card[data-card="' + id + '"]')
  const slots = (p: Page) => p.locator('[data-slot][data-card]')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '七並べ' })).toBeVisible()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await shot(page, 'desktop')
  await button(page, 'Create room').click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Fewer players').click()
  await expect(modal).toContainText('3 players')
  await expect(modal.getByLabel('Fewer players')).toBeDisabled()
  await modal.getByLabel('More players').click()
  await expect(modal).toContainText('4 players')
  await expect(button(page,'Honest')).toHaveAttribute('aria-pressed','true')
  await expect(autoSevens(page)).toBeChecked()
  await button(page,'Bluff').click()
  await shot(page, 'create')
  await button(page, 'Create room').last().click()
  await page.waitForURL(/\/board\/[A-Z]{4}$/)
  const code = page.url().slice(-4)
  await expect(page.getByRole('heading', { name: 'Players' })).toBeVisible()
  await expect(button(page,'Bluff')).toHaveAttribute('aria-pressed','true')
  await alice.goto('/')
  await shot(alice, 'phone')
  await button(alice, 'Join room').tap()
  await alice.getByLabel('Room code', { exact: true }).fill(code.toLowerCase())
  await alice.getByLabel('Your name').fill('Alice')
  await button(alice, 'Mocha').tap()
  await shot(alice, 'avatars')
  await button(alice, 'Join room').last().tap()
  await button(alice, 'Ready').tap()
  await expect.poll(() => state(page).players[0]?.avatar).toBe('mocha')
  await ben.goto('/join/' + code)
  await ben.getByLabel('Your name').fill('Ben')
  // Test an uploaded portrait using a local drawing, without a personal photo.
  await button(ben, 'Gray cat').click()
  const portrait = await button(ben, 'Tiger').locator('.pet-face').screenshot()
  await ben.getByLabel('Avatar photo').setInputFiles({ name: 'tiger.png', mimeType: 'image/png', buffer: portrait })
  await expect(ben.locator('.picker .upload .pet-photo')).toBeVisible()
  await button(ben, 'Join room').last().click()
  await expect(page.getByText('Ben', { exact: true })).toBeVisible()
  await cora.goto('/join/' + code)
  await cora.getByLabel('Your name').fill('Cora')
  await button(cora, 'White Pomeranian').tap()
  await button(cora, 'Join room').last().tap()
  await button(cora, 'Ready').tap()
  await expect(page.getByText('Cora', { exact: true })).toBeVisible()
  await dan.goto('/join/' + code)
  await dan.getByLabel('Your name').fill('Dan')
  await button(dan, 'Panda').tap()
  await button(dan, 'Join room').last().tap()
  await button(dan, 'Ready').tap()
  await expect.poll(() => state(page).players[3]?.avatar).toBe('panda')
  await expect(dan.locator('.room')).toHaveCSS('transform', 'none')
  await shot(page, 'lobby')
  await shot(alice, 'waiting')
  await expectNoScroll(alice)
  // Both settings belong to the host. Nobody can opt out individually.
  await expect(autoSevens(page)).toBeChecked()
  await button(page,'Honest').click()
  await autoSevens(page).click()
  await expect(autoSevens(page)).not.toBeChecked()
  for (const p of people) {
    await expect(autoSevens(p)).toHaveCount(0)
    await expect(p.locator('.room-rules.summary')).toContainText('Manual 7s')
    expect(state(p).settings).toEqual({mode:'honest',autoSevens:false})
  }
  await viewer.goto('/board/' + code)
  await button(viewer, 'Room options').click()
  await expect(viewer.getByText('Host controls')).toHaveCount(0)
  await button(viewer, 'Close').click()
  await button(ben, 'Ready').click()
  await expect(page.getByText(/Dealing in/)).toBeVisible()
  const hand = alice.locator('.hand-card')
  await expect(hand).toHaveCount(14)
  for (const p of [ben, cora, dan]) await expect(p.locator('.hand-card')).toHaveCount(13)
  await expect(page.locator('.hand-card')).toHaveCount(0)
  await expect(viewer.locator('.hand-card')).toHaveCount(0)
  expect(state(page).me).toBeNull()
  expect(state(viewer).me).toBeNull()
  expect(new Set(people.flatMap(p => state(p).me!.hand)).size).toBe(53)
  await expect(alice.locator('.ladder-board')).toHaveCount(0)
  await expect(ben.locator('.ladder-board')).toHaveCount(0)
  await expect(alice.locator('.seat-list')).toHaveCount(0)
  await expect(button(alice, 'Show board')).toBeVisible()
  await expect(slots(page)).toHaveCount(0)
  await button(page, 'Room options').click()
  await button(page, 'Pause play').click()
  await expect(alice.getByText('Game paused')).toBeVisible()
  await button(page, 'Resume play').click()
  await expect(alice.getByText('Place the sevens', { exact: true })).toBeVisible()
  await shot(alice, 'sevens')
  await expectNoScroll(alice)
  for (const p of [cora, dan]) {
    await expectNoScroll(p)
    await expect(p.locator('.room')).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
    const rack = p.locator('.hand-card')
    const head = (await rack.first().boundingBox())!
    const tail = (await rack.last().boundingBox())!
    expect(head.y).toBeLessThan(tail.y)
    const moved = await rack.last().getAttribute('data-card')
    await swipe(p, tail.x + 12, tail.y + 12, head.x + 12, head.y + 12)
    await expect(rack.first()).toHaveAttribute('data-card', moved!)
    await button(p, 'Show board').tap()
    await expect(p.locator('.ladder-board')).toBeVisible()
    await expectNoScroll(p)
    await shot(p, 'locked-board-' + p.viewportSize()!.width)
    await button(p, 'Hide board').tap()
    await button(p, 'Room options').tap()
    await expect(p.getByRole('dialog')).toBeInViewport({ratio: .98})
    await button(p, 'Close').tap()
    await shot(p, 'locked-hand-' + p.viewportSize()!.width)
  }
  await expect(ben.locator('.room')).toHaveCSS('transform', 'none')
  const labels = () => hand.evaluateAll(cards => cards.map(c => c.getAttribute('data-card')))
  const initial = await labels()
  const first = (await hand.first().boundingBox())!
  const last = (await hand.last().boundingBox())!
  await swipe(alice, last.x + 14, last.y + 14, first.x + 14, first.y + 14)
  const reordered = [initial.at(-1), ...initial.slice(0, -1)]
  await expect.poll(labels).toEqual(reordered)
  await alice.reload()
  await expect.poll(labels).toEqual(reordered)
  await expect(alice.locator('.hand-sort button')).toHaveCount(1)
  await button(alice, 'Sort').tap()
  const suitOrder = [...SUITS.flatMap(suit => RANKS.map(rank => rank + suit)), JOKER]
  await expect.poll(labels).toEqual(suitOrder.filter(card => initial.includes(card)))
  await expect(alice.locator('.ladder-board')).toHaveCount(0)
  await button(alice, 'Show board').tap()
  await expect(alice.locator('.ladder-board')).toBeVisible()
  await expectNoScroll(alice)
  // Leave room for the browser bars on shorter landscape phone screens.
  await alice.setViewportSize({ width: 667, height: 280 })
  await expectNoScroll(alice)
  await shot(alice, 'short-board')
  await button(alice, 'Hide board').tap()
  await expect(alice.locator('.ladder-board')).toHaveCount(0)
  await expectNoScroll(alice)
  await shot(alice, 'short-hand')
  await alice.setViewportSize({ width: 844, height: 390 })
  await hand.first().tap()
  await expect(hand.first()).toHaveAttribute('aria-pressed', 'true')
  await alice.locator('.round-status').tap()
  await expect(hand.first()).toHaveAttribute('aria-pressed', 'false')
  for (const [i, id] of ['7C','7S','7D','7H'].entries()) {
    const p = people.find(p => state(p).me!.hand.includes(id))!
    const target = card(p, id)
    if (i === 0) {
      const box = (await target.boundingBox())!
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      if (p === cora || p === dan) await swipe(p, x, y, p.viewportSize()!.width - 20, y)
      else await swipe(p, x, y, x, Math.max(20, y - 210))
    } else {
      await target.tap()
      await expect(target).toHaveAttribute('aria-pressed', 'true')
      await target.tap()
    }
    await expect(slots(page)).toHaveCount(i + 1)
    if (i < 3) await expect(page.getByText('Place the sevens')).toBeVisible()
  }
  await expect(alice.getByText('Your turn')).toBeVisible()
  await expect(page.locator('.seat.current')).toContainText('Alice')
  await expect(viewer.locator('.flat-cards canvas:visible')).toHaveCount(4)
  await expect(slots(viewer)).toHaveCount(4)
  await expect(page.locator('[data-slot^="7"]')).toHaveCount(4)
  // A remote board can use a different language without changing the host or phones.
  await button(viewer, 'Language').click()
  await button(viewer, '简体中文').click()
  await expect(viewer.locator('.ladder-board')).toHaveAttribute('aria-label', /^牌桌：/)
  await expect(page.locator('.ladder-board')).toHaveAttribute('aria-label', /^Board: /)
  await expect(button(alice,'Show board')).toBeVisible()
  await button(viewer,'语言').click()
  await button(viewer,'English').click()
  await expect(button(ben, 'Ask for card')).toHaveCount(0)
  if (process.env.PREVIEW) await ben.waitForTimeout(650)
  await shot(page, 'start')
  await shot(alice, 'hand')
  await shot(ben, 'tablet')
  if (process.env.PREVIEW) {
    await button(alice, 'Show board').click()
    await expect(alice.locator('.ladder-board')).toBeVisible()
    await alice.waitForTimeout(800)
    await shot(alice, 'landscape-deal')
    await button(alice, 'Hide board').click()
    await expect(alice.locator('.ladder-board')).toHaveCount(0)
    await alice.setViewportSize({ width: 390, height: 844 })
    await expect(hand.first()).toBeVisible()
    await shot(alice, 'portrait-hand')
    await alice.setViewportSize({ width: 844, height: 390 })
  }
  const totals = new Map<string, number>()
  let checkedHandoff = false
  for (const round of [1, 2]) {
    expect(state(viewer).players.find(p => p.name === 'Dan')?.avatar).toBe('panda')
    await expect(viewer.locator('.seat').filter({hasText:'Dan'}).locator('svg.pet-face')).toBeVisible()
    // Follow an entire round using the same buttons a player uses.
    for (let n = 0; state(page).phase !== 'finished'; n++) {
      expect(n).toBeLessThan(160)
      const before = state(page)
      const who = before.request?.giverId ?? before.turnId
      const actor = people.find(p => state(p).me?.id === who)!
      await expect(page.locator('.seat.current')).toContainText(before.players.find(p => p.id === who)!.name)
      await expect.poll(() => state(actor).step).toBe(before.step)
      const { moves, canAsk } = state(actor).me!
      if (!before.request && !moves.length) {
        expect(canAsk).toBe(true)
        await expect(button(viewer, 'Ask for card')).toHaveCount(0)
        await button(actor, 'Ask for card').click()
      } else {
        const asker = before.request && !checkedHandoff
          ? people.find(p => state(p).me?.id === before.request?.askerId)
          : undefined
        if (asker) {
          await expect(asker.locator('[data-exchange="waiting"] h2')).toHaveText('Waiting for a card')
          await expect(actor.locator('[data-exchange="giving"] h2')).toHaveText('Give a card')
          await expect(asker.locator('.exchange-name')).toContainText(before.players.find(p => p.id === who)!.name)
          await expect(actor.locator('.exchange-hint strong')).toContainText('Tap twice')
          for (const p of [page, viewer, ...people]) {
            if (p !== actor && p !== asker) await expect(p.locator('[data-exchange]')).toHaveCount(0)
          }
        }
        const selected = before.request
          ? moves.find(([id]) => id === before.bomb) ?? moves[0]
          : moves.find(m => m.length === 2) ?? moves[0]
        if (before.request) expect(selected?.length).toBe(1)
        for (const id of selected) await card(actor, id).press('Enter')
        if (asker) await expect(actor.locator('.exchange-hint strong')).toContainText('Tap again')
        await card(actor, selected[0]).press('Enter')
        if (asker) {
          await expect(asker.locator('[data-exchange]')).toHaveCount(0)
          await expect(actor.locator('[data-exchange]')).toHaveCount(0)
          checkedHandoff = true
        }
      }
      await expect.poll(() => state(page).step, { intervals: [30, 60, 90] }).toBe(before.step + 1)
      const after = state(page)
      if (after.phase === 'playing') {
        const i = after.players.findIndex(p => p.id === before.turnId)
        const clockwise = [...after.players.slice(i + 1), ...after.players.slice(0, i)]
        const next = clockwise.find(p => !p.place)!.id
        expect(after.request?.giverId ?? after.turnId).toBe(next)
      }
      if (n === 5) {
        await expect.poll(() => state(viewer).step).toBe(before.step + 1)
        await page.reload()
        await expect(slots(page)).toHaveCount(state(viewer).plays.length)
      }
      if (n === 18 && process.env.PREVIEW) {
        await page.waitForTimeout(700)
        await shot(page, 'table')
        await shot(alice, 'landscape')
        await button(alice, 'Show board').tap()
        await shot(alice, 'landscape-table')
        await alice.setViewportSize({ width: 390, height: 844 })
        await shot(alice, 'phone-table')
        await button(alice, 'Hide board').tap()
        await alice.setViewportSize({ width: 844, height: 390 })
      }
    }
    await expect(viewer.getByRole('table', { name: 'Round results' })).toBeVisible()
    const result = state(page)
    const ranked = [...result.players].sort((a,b) => b.total - a.total || a.place! - b.place!)
    for (const p of ranked) {
      const total = (totals.get(p.id) ?? 0) + 4 - p.place!
      expect(p.total).toBe(total)
      totals.set(p.id, total)
    }
    const winner = ranked.find(p => p.place === 1)!
    if (round === 1) {
      for (const screen of [page, alice]) {
        await button(screen, 'Explain game modes').click()
        const popup = screen.getByRole('dialog', { name: 'How to play' })
        await expect(popup.getByRole('tab', { selected: true })).toHaveAccessibleName('Honest / Bluff')
        await expect(popup.getByRole('tabpanel')).toContainText('You can always give your last card')
        await popup.getByRole('button', { name: 'Close', exact: true }).click()
      }
    }
    for (const screen of [page, viewer, ...people]) {
      await expect(screen.getByRole('heading', { name: winner.name + ' wins round ' + round + '!' })).toBeVisible()
      const rows = screen.locator('.score-sheet tbody tr')
      await expect(rows.locator('strong')).toHaveText(ranked.map(p => p.name))
      await expect(rows.locator('.score-portrait .pet-face')).toHaveCount(3)
      const photo = rows.filter({ hasText: 'Ben' }).locator('.score-portrait .pet-photo')
      await expect(photo).toHaveAttribute('src', ranked.find(p => p.name === 'Ben')!.avatar)
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
      expect(await rows.locator('.score-portrait > *').evaluateAll(faces => faces.every(face => {
        const box = face.getBoundingClientRect()
        return box.width >= 20 && box.width === box.height
      }))).toBe(true)
      await expect(rows.locator('.score-total')).toHaveText(ranked.map(p => String(p.total)))
      await expect(rows.locator('[aria-label="Overall leader"]')).toHaveCount(ranked.filter(p => p.total === ranked[0].total).length)
    }
    await shot(page, 'results-' + round)
    await shot(cora, 'locked-results-' + round)
    await shot(dan, 'short-results-' + round)
    await button(alice, 'Yes').tap()
    await button(cora, 'Yes').tap()
    await button(dan, 'No').tap()
    await expect(ben.getByText('Waiting for 1 vote')).toBeVisible()
    await expect(ben.getByRole('timer')).toHaveCount(0)
    await button(ben, 'No').tap()
    await expect(alice.getByRole('timer')).toContainText('Game ends in')
    await expect(alice.getByText('Fewer than three voted yes.')).toBeVisible()
    const endingDeadline = state(alice).countdownEndsAt!
    if (round === 1) {
      await expect(autoSevens(page)).not.toBeChecked()
      await autoSevens(page).click()
      await expect(autoSevens(page)).toBeChecked()
      await expect.poll(() => state(viewer).countdownEndsAt).toBeGreaterThan(endingDeadline)
      for (const p of people) await expect(autoSevens(p)).toHaveCount(0)
      await expect(viewer.locator('.room-rules.summary')).toContainText('Auto 7s')
    }
    await shot(alice, 'vote-' + round)
    await expectNoScroll(alice)
    await button(ben, 'Yes').tap()
    await expect(viewer.getByText(/Shuffling in/)).toBeVisible()
    expect(state(viewer).countdownEndsAt).toBeGreaterThan(endingDeadline)
    if (round === 1) {
      const initialDeadline = state(viewer).countdownEndsAt!
      await button(dan, 'Yes').tap()
      await expect.poll(() => state(viewer).countdownEndsAt).toBeGreaterThan(initialDeadline)
    } else {
      await button(page,'Bluff').click()
      await expect(viewer.locator('.room-rules.summary')).toContainText('Bluff')
    }
    const votes = state(viewer)
    const returning = votes.players.filter(p => p.vote).map(p => p.id)
    const firstIndex = votes.players.findIndex(p => p.id === winner.id)
    const starter = [...votes.players.slice(firstIndex), ...votes.players.slice(0, firstIndex)].find(p => p.vote)!
    const screens = [page, viewer, ...people.slice(0, round === 1 ? 4 : 3)]
    await expect(page.locator('.seat-shuffle')).toBeVisible()
    const shuffle = state(page)
    const order = shuffle.players.map(p => p.id)
    expect(shuffle.phase).toBe('shuffling')
    expect(shuffle.round).toBe(round + 1)
    expect(shuffle.shuffleFrom).toEqual(returning)
    expect([...order].sort()).toEqual([...returning].sort())
    if (order.length === 3) {
      expect(order.filter((id, i) => id === returning[i])).toHaveLength(1)
    } else {
      expect(order.every((id, i) => id !== returning[i] && id !== votes.players[i].id)).toBe(true)
    }
    expect(shuffle.starterId).toBe(starter.id)
    expect(shuffle.turnId).toBeNull()
    expect(shuffle.plays).toEqual([])
    await Promise.all(screens.map(async screen => {
      await expect(screen.locator('.seat-shuffle')).toBeVisible()
      await expect(screen.locator('.hand-card')).toHaveCount(0)
      expect(state(screen).players).toEqual(shuffle.players)
      expect(state(screen).countdownEndsAt).toBe(shuffle.countdownEndsAt)
      if (screen === page || screen === viewer) expect(state(screen).me).toBeNull()
      else expect(state(screen).me?.hand).toEqual([])
    }))
    await expect(page.locator('.seat-shuffle')).toHaveAttribute('data-revealed', 'true')
    await expect(page.locator('.shuffle-card .shuffle-name')).toHaveText(shuffle.players.map(p => p.name))
    await expect(page.locator('.shuffle-card[data-starter=true]')).toHaveAttribute('data-player-id', starter.id)
    await shot(page, 'shuffle-' + (round + 1))
    await expect(page.locator('.seat-shuffle')).toHaveCount(0)
    await expect(page.getByText('Round ' + (round + 1), {exact:true})).toBeVisible()
    await expect(slots(viewer)).toHaveCount(4)
    await expect(viewer.locator('.seat-label strong')).toHaveText(shuffle.players.map(p => p.name))
    const dealt = state(page)
    expect(dealt.round).toBe(shuffle.round)
    expect(dealt.turnId).toBe(starter.id)
    expect(dealt.players.map(p => p.id)).toEqual(order)
    expect(dealt.shuffleFrom).toBeUndefined()
    for (const [i, p] of dealt.players.entries()) {
      const offset = (i - order.indexOf(starter.id) + order.length) % order.length
      expect(p.count + dealt.plays.filter(c => c.playerId === p.id).length).toBe(Math.floor((52 - offset) / order.length) + 1)
    }
    expect(state(page).players).toHaveLength(round === 1 ? 4 : 3)
    expect(state(page).settings).toEqual({mode:round === 1 ? 'honest' : 'bluff',autoSevens:true})
    if (round === 1) expect(state(page).starterId).toBe(winner.id)
    else await expect(dan).toHaveURL(/\/board\/[A-Z]{4}$/)
    await expect(page.locator('.seat.current')).toContainText(state(page).players.find(p => p.id === state(page).starterId)!.name)
  }
  expect(crashes).toEqual([])
  await Promise.all([...people, viewer].map(p => p.close()))
})

test('a creator on a phone can join, return to their seat and manage the lobby', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/')
  await button(page, 'Create room').click()
  await button(page, 'Open lobby').click()
  await button(page, 'Create room').last().click()
  await page.waitForURL(/\/board\/[A-Z]{4}$/)
  const code = page.url().slice(-4)
  await page.getByRole('link', { name: 'Join on this device' }).click()
  await page.getByLabel('Your name').fill('Jo')
  await button(page, 'Join room').last().click()
  await expect(button(page, 'Lock lobby')).toBeDisabled()
  await page.goto('/board/' + code)
  await page.getByRole('link', { name: 'Return to my hand' }).click()
  await expect(button(page, 'Ready')).toBeVisible()
  await page.getByRole('link', { name: '七並べ home' }).click()
  await page.getByRole('link', { name: 'Return to ' + code }).click()
  await expect(page.getByText('Jo', { exact: true })).toBeVisible()
  await button(page, 'Room options').click()
  await expect(page.getByRole('heading', { name: 'Host controls' })).toBeVisible()
  await button(page, 'Leave room').click()
  await button(page, 'Confirm').click()
  await expect(page.getByRole('link', { name: 'Join on this device' })).toBeVisible()
})

test('a joker pair, a forced request and flicking away a final bomb in portrait lock', async ({ browser }) => {
  // Fix just the hands in this test so rare cases get deterministic gesture
  // coverage. The live multi-client test above uses a fresh shuffled deck.
  const room = createRoom('TEST', 4, Date.now())
  const seats = ['Hana', 'Aki', 'Rin', 'Nao'].map(name => join(room, name))
  const online = new Set(seats.map(s => s.playerId))
  const users = seats.map(s => authenticate(room, { type: 'hello', playerToken: s.playerToken }))
  for (const user of users) {
    command(room, user, { type: 'ready', ready: true }, online)
  }
  reconcile(room, online, 0)
  reconcile(room, online, 5000)
  const [a,b,c,d] = seats.map(s => s.playerId)
  room.game!.hands = { [a]: ['5S','JOKER','6S'], [b]: ['KH','8H'], [c]: ['8C','9C'], [d]: ['AC'] }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await page.addInitScript(({ playerId, playerToken }) => {
    localStorage.setItem('7ladder:room:TEST', JSON.stringify({ playerId, playerToken }))
  }, seats[0])
  let refresh = () => {}
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    refresh = () => socket.send(JSON.stringify({ type: 'state', room: view(room, users[0], online), now: Date.now() }))
    socket.onMessage(data => {
      const msg = JSON.parse(data.toString())
      if (msg.type !== 'hello' && msg.type !== 'ping') command(room, users[0], msg, online)
      refresh()
    })
  })
  await page.goto('/play/TEST')
  await expect(page.locator('.ladder-board')).toHaveCount(0)
  await button(page, 'Show board').click()
  const card = (id: string) => page.locator('.hand-card[data-card="' + id + '"]')
  await card('5S').click()
  await card('JOKER').click()
  await expect(page.locator('.hand-card[aria-pressed=true]')).toHaveCount(2)
  await card('JOKER').click()
  await expect(page.locator('[data-slot="6S"][data-card="JOKER"]')).toHaveCount(1)
  await expect(card('6S')).toHaveAccessibleName(/bomb/)
  const advance = (index: number, id: string) => command(room, users[index],
    { type: 'play', cards: [id], step: room.game!.step, round: room.round }, online)
  advance(1,'8H')
  advance(2,'8C')
  // Nao is blocked. Nobody else sees that until she asks.
  refresh()
  await expect(page.getByText('Nao’s turn')).toBeVisible()
  await expect(button(page, 'Ask for card')).toHaveCount(0)
  expect(room.game!.request).toBeNull()
  command(room, users[3], { type: 'ask', step: room.game!.step, round: room.round }, online)
  expect(view(room, users[0], online).me!.moves).toEqual([['6S']])
  refresh()
  await expect(page.getByRole('heading', { name: 'Give a card' })).toBeVisible()
  await expect(page.locator('.exchange-name')).toContainText('Nao')
  await expect(page.locator('.exchange-avatar')).toBeVisible()
  await shot(page, 'give')
  // The physical top of the rotated hand is the right edge of the viewport.
  await card('6S').tap()
  await expect(page.locator('.exchange-hint strong')).toContainText('Tap again')
  const box = (await card('6S').boundingBox())!
  const y = box.y + box.height / 2
  await swipe(page, box.x + box.width / 2, y, 365, y)
  await expect(page.getByText(/You finished 1st/)).toBeVisible()
  await expect(page.locator('[data-exchange]')).toHaveCount(0)
  await expect(page.getByText('Aki’s turn')).toBeVisible()
  expect(room.game!.hands[d]).toContain('6S')
  // Rin can also give away a final card that connects directly to the board.
  command(room, users[1], { type: 'ask', step: room.game!.step, round: room.round }, online)
  expect(view(room, users[2], online).me!.moves).toEqual([['9C']])
  command(room, users[2], { type: 'give', card: '9C', step: room.game!.step, round: room.round }, online)
  expect(room.game!.hands[b]).toContain('9C')
  expect(view(room, users[0], online).players[2].place).toBe(2)
  await page.close()
})
