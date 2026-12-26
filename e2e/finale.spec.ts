import { expect, test } from '@playwright/test'
import { COUNTDOWN_MS } from '../shared/protocol'
import { authenticate, command, createRoom, join, PUBLIC, reconcile, view } from '../server/room'

test('all No votes count down to the joint overall winners until Return home', async ({ page }) => {
  const now = Date.now()
  const room = createRoom('TEST', 4, now)
  const seats = [['Aki', 'mocha'], ['Ren', 'tiger'], ['Hana', 'rabbit'], ['Kai', 'pomeranian']]
    .map(([name, avatar]) => join(room, name, avatar))
  const online = new Set(seats.map(s => s.playerId))
  const users = seats.map(s => authenticate(room, { type: 'hello', playerToken: s.playerToken }))
  for (const user of users) command(room, user, { type: 'ready', ready: true }, online)
  reconcile(room, online, now - COUNTDOWN_MS)
  reconcile(room, online, now)

  // Hana won the final round, but Aki and Ren share first place on total points.
  const [aki, ren, hana, kai] = seats.map(s => s.playerId)
  room.game!.places = [hana, aki, ren, kai]
  room.phase = 'finished'
  room.round = 4
  room.players.forEach((player, i) => { player.total = [9, 9, 4, 2][i] })
  function voteNo(index: number) {
    command(room, users[index], { type: 'vote', yes: false, round: room.round }, online, now)
    reconcile(room, online, now)
  }
  for (const i of [0, 1, 2]) voteNo(i)

  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.clock.install({ time: now - 10_000 })
  let sync = () => {}
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    sync = () => socket.send(JSON.stringify({ type: 'state', room: view(room, PUBLIC, online), now }))
    socket.onMessage(sync)
  })
  await page.goto('/board/TEST')
  await expect(page.getByRole('heading', { name: 'Hana wins round 4!' })).toBeVisible()
  await expect(page.getByText('Waiting for 1 vote')).toBeVisible()
  await page.clock.pauseAt(now)
  const timer = page.getByRole('timer')
  await expect(timer).toHaveCount(0)
  voteNo(3)
  sync()
  await expect(timer).toHaveText(/Game ends in\s*5/)
  await page.clock.fastForward(2000)
  await expect(timer).toHaveText(/Game ends in\s*3/)
  await expect(page.locator('.celebration')).toHaveCount(0)
  await page.clock.fastForward(COUNTDOWN_MS - 2000)
  reconcile(room, online, now + COUNTDOWN_MS)
  sync()

  const title = page.getByRole('heading', { name: 'Joint winners' })
  await expect(title).toBeVisible()
  await expect(page.locator('.champion-name')).toHaveText(['Aki', 'Ren'])
  await expect(page.locator('.champion-medal .pet-face')).toHaveCount(2)
  await expect(page.locator('.champion-score')).toHaveText(/9\s*points each/)
  await expect(page.getByRole('table')).toHaveCount(0)
  if (process.env.PREVIEW) {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1050)
    await page.screenshot({ path: '.tmp/finale-preview.png' })
  }
  await page.clock.fastForward(90_000)
  await expect(title).toBeVisible()
  await page.reload()
  await expect(title).toBeVisible()
  await page.getByRole('link', { name: 'Return home' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: '七並べ' })).toBeVisible()
})
