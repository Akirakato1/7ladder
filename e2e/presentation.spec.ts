import { test, expect } from '@playwright/test'
import { AVATARS } from '../shared/avatar'
import type { RoomView } from '../shared/protocol'
import { createRoom, join, PUBLIC, view } from '../server/room'

test('all 53 faces can be inspected, including the joker', async ({ page }) => {
  await page.setViewportSize({width: 1540, height: 1100})
  await page.goto('/deck')
  await expect(page.locator('.deck-row canvas')).toHaveCount(53)
  // At 300px print width, check the actual ink, including descending
  // numerals such as Georgia's 3. Leave a clear band above the suit.
  const corners = await page.locator('.deck-row:not(.joker) canvas').evaluateAll(nodes => nodes.map(node => {
    const pixels = (node as HTMLCanvasElement).getContext('2d')!.getImageData(11, 10, 47, 90).data
    const rows = Array.from({length: 90}, (_, y) => {
      for (let x = 0; x < 47; ++x) if (pixels[(47 * y + x) * 4 + 1] < 100) return true
      return false
    })
    const rank = rows.slice(0, 50)
    return { top: rank.indexOf(true), bottom: rank.lastIndexOf(true), suit: rows.indexOf(true, 50) }
  }))
  expect(corners).toHaveLength(52)
  for (const {top, bottom, suit} of corners) {
    expect(top).toBeGreaterThan(0)
    expect(bottom - top).toBeGreaterThan(30)
    expect(suit - bottom).toBeGreaterThanOrEqual(8)
  }
  const bottoms = corners.map(c => c.bottom)
  expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(2)
  await page.getByRole('button', { name: 'Ace of spades' }).click()
  await expect(page.getByRole('dialog').locator('canvas')).toHaveJSProperty('width', 800)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  if (process.env.PREVIEW) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({path: '.tmp/deck.png', fullPage: true})
    // Show representative artwork together at print size for review.
    await page.setViewportSize({width: 1432, height: 402})
    await page.evaluate(() => {
      const strip = document.createElement('div')
      for (const id of ['AS','7H','JC','QD','KS','JOKER']) {
        strip.append(document.querySelector('.deck [data-card="' + id + '"] .deck-face')!)
      }
      strip.style.cssText = 'display:grid;grid-template-columns:repeat(6,208px);gap:20px;justify-content:center;align-content:center;min-height:100vh'
      document.querySelector('.deck')!.replaceWith(strip)
    })
    await page.screenshot({path: '.tmp/card-designs.png'})
  }
})

test('join controls scale up for shared screens and fit on upright and sideways phones', async ({ page }) => {
  await page.goto('/join/TEST')
  const form = page.getByRole('dialog')
  await form.getByRole('button', { name: 'White Pomeranian' }).click()
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [[320,568],[390,844],[844,390],[820,1180],[1280,720],[1920,1080]]) {
    await page.setViewportSize({ width, height })
    const metrics = await form.evaluate(dialog => {
      const size = (selector: string) => parseFloat(getComputedStyle(dialog.querySelector(selector)!).fontSize)
      return {
        overflow: [dialog.scrollWidth - dialog.clientWidth, dialog.scrollHeight - dialog.clientHeight],
        label: size('label'), button: size('.primary'),
        avatar: dialog.querySelector('.picker-grid button')!.getBoundingClientRect().width,
      }
    })
    expect(metrics.overflow, width + '×' + height).toEqual([0,0])
    expect(metrics.label).toBeGreaterThanOrEqual(width >= 1280 ? 21 : 16)
    expect(metrics.button).toBeGreaterThanOrEqual(width >= 1280 ? 25 : 20)
    expect(metrics.avatar).toBeGreaterThanOrEqual(width >= 1280 ? 100 : 44)
    await expect(form.getByRole('button', {name:'Join room'})).toBeInViewport({ratio:1})
  }
})

test('a photo is center cropped, uploaded and shown as a static avatar', async ({ page }) => {
  await page.setViewportSize({width: 844, height: 390})
  await page.goto('/')
  await page.getByRole('button', {name:'Create room'}).click()
  await page.getByRole('dialog').getByRole('button', {name:'Create room'}).click()
  await page.getByRole('link', { name:'Join on this device' }).click()
  const choices = page.locator('.picker')
  await expect(choices.locator('svg.pet-face')).toHaveCount(8)
  const panda = choices.getByRole('button', {name:'Panda', exact:true})
  await panda.click()
  await expect(panda).toHaveAttribute('aria-pressed','true')
  await expect(panda.locator('.pet-face')).toHaveAttribute('data-mood','play')
  await expect(choices.locator('.picker-title span')).toHaveText('Panda')
  const buffer = await choices.screenshot()
  await page.getByLabel('Avatar photo').setInputFiles({name:'photo.png', mimeType:'image/png', buffer})
  await expect(choices.locator('img')).toBeVisible()
  await page.getByLabel('Your name').fill('Photo')
  await page.getByRole('dialog').getByRole('button', {name:'Join room'}).click()
  const photo = page.locator('.roster .pet-photo')
  await expect(photo).toBeVisible()
  await expect(photo).toHaveAttribute('src', /^\/api\/rooms\/.+\/avatar\//)
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(160)
  expect(await photo.evaluate(el => el.getAnimations().length)).toBe(0)
  await page.reload()
  await expect(photo).toBeVisible()
})

test('six seats, visible turn, expressive avatars and event audio on the shared screen', async ({ page }) => {
  const room = createRoom('TEST', 6, Date.now())
  const ids = ['Hana', 'Ren', 'Yuki', 'Kaito', 'Mio', 'Sora'].map((n,i) => join(room,n,AVATARS[[1,4,2,5,3,6][i]]).playerId)
  const state: RoomView = view(room, PUBLIC, new Set(ids))
  state.phase = 'playing'
  state.turnId = ids[2]
  state.turnStartedAt = Date.now()
  state.round = 1
  const cards = '7S 7H 7C 7D 8S 6H 8C 9C 8H 6S 5S 6C 9S 8D 10C 10S JS 5H 9H 6D 4S 5C JC QC KC 4H 9D 5D 4C 3S 10H'.split(' ')
  state.plays = cards.map((card,i) => ({card,slot:card,playerId:ids[(i+1)%6]}))
  state.step = cards.length
  state.players.forEach((p,i) => { p.count = [4,3,5,2,3,5][i] })
  await page.setViewportSize({width: 1536, height: 900})
  await page.addInitScript(() => {
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(...args) {
      const [when = 0, offset = 0, duration = 0] = args
      if (this.buffer && duration > 0 && offset + duration <= this.buffer.duration) {
        const rate = this.buffer.sampleRate
        const samples = this.buffer.getChannelData(0).subarray(Math.round(rate * offset), Math.round(rate * (offset + duration)))
        const data = document.documentElement.dataset
        if (samples.some(x => Math.abs(x) > .001)) {
          data.sounds = String(Number(data.sounds || 0) + 1)
          data.starts = JSON.stringify([...JSON.parse(data.starts || '[]'), when])
        }
      }
      return original.apply(this,args)
    }
  })
  let sync = () => {}
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    sync = () => socket.send(JSON.stringify({type:'state',room:state,now:Date.now()}))
    socket.onMessage(sync)
  })
  await page.goto('/board/TEST')
  await expect(page.locator('.seat')).toHaveCount(6)
  await expect(page.locator('.seat.current')).toContainText('Yuki')
  const latest = page.locator('.last-play .card-mark')
  await expect(latest).toHaveAccessibleName('10 of hearts')
  await expect(latest).toHaveText('10')
  await expect(latest).toHaveAttribute('data-ink', 'red')
  await expect(latest.locator('svg')).toBeVisible()
  // Playable ranks and the other empty spaces must look alike.
  const guides = page.locator('[data-slot]:not([data-card]) > g')
  await expect(guides).toHaveCount(52 - cards.length)
  const styles = await guides.evaluateAll(groups => groups.map(group => [
    getComputedStyle(group).opacity,
    getComputedStyle(group.querySelector('text')!).fill,
    getComputedStyle(group.querySelector('path')!).stroke,
  ].join('/')))
  expect(new Set(styles).size).toBe(1)
  await expect(page.locator('.seat-avatar svg')).toHaveCount(6)
  await expect(page.locator('.history, .round-status, .hand-card')).toHaveCount(0)
  // The board may already be audible without interaction on this browser.
  const mute = page.getByRole('button', {name:'Mute sounds'})
  if (await mute.isVisible()) await mute.click()
  await page.getByRole('button', {name:'Enable sounds'}).click()
  await expect(page.getByRole('button', {name:'Mute sounds'})).toBeVisible()
  const sounds = () => page.evaluate(() => Number(document.documentElement.dataset.sounds || 0))
  await expect.poll(sounds).toBeGreaterThan(0)
  if (process.env.PREVIEW) {
    await page.waitForTimeout(1400)
    await page.screenshot({path:'.tmp/shared-board.png',animations:'disabled'})
  }
  for (const [width,height] of [[1280,720],[1920,1080],[1536,900]]) {
    await page.setViewportSize({width,height})
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0)
  }
  const before = await sounds()
  state.step++
  state.turnStartedAt = Date.now()
  state.request = {askerId:ids[2],giverId:ids[3]}
  sync()
  await expect(page.locator('.seat').nth(2).locator('svg.pet-face')).toHaveAttribute('data-mood','ask')
  await expect.poll(sounds).toBeGreaterThan(before)
  state.step++
  state.lastGift = state.request
  state.request = null
  state.turnId = ids[3]
  state.turnStartedAt = Date.now()
  sync()
  await expect(page.locator('.seat.current .pet-face')).toHaveAttribute('data-mood','give')
  state.turnStartedAt = Date.now() - 13000
  sync()
  await expect(page.locator('.seat.current .pet-face')).toHaveAttribute('data-mood','thinking')
  const prior = await sounds()
  state.step++
  state.turnId = ids[4]
  state.lastGift = null
  state.plays.push({playerId:ids[3],card:'3H',slot:'3H'})
  state.turnStartedAt = Date.now()
  sync()
  await expect.poll(sounds).toBe(prior + 3)
  const [slide, land, turn] = await page.evaluate(() => JSON.parse(document.documentElement.dataset.starts!).slice(-3))
  expect(land - slide).toBeGreaterThan(.3)
  expect(turn - land).toBeGreaterThan(.14)
  await page.getByRole('button', {name:'Mute sounds'}).click()
  await expect(page.getByRole('button', {name:'Enable sounds'})).toBeVisible()
  const muted = await sounds()
  state.step++
  state.turnId = ids[5]
  state.plays.push({playerId:ids[4],card:'2H',slot:'2H'})
  state.turnStartedAt = Date.now()
  sync()
  await expect(page.locator('.seat').nth(4).locator('.pet-face')).toHaveAttribute('data-mood','play')
  await expect(page.locator('.seat').nth(4).locator('.pet-face')).toHaveAttribute('data-mood','idle')
  expect(await sounds()).toBe(muted)
})
