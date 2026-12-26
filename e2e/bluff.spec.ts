import { expect, test, type Page } from '@playwright/test'
import { authenticate, command, createRoom, join, PUBLIC, reconcile, view } from '../server/room'
import { COUNTDOWN_MS, type ClientMessage, type GameMode } from '../shared/protocol'

// Stage a specific exchange and exercise the real server commands and private views.
async function setupHand(page: Page, mode: GameMode, seat: number, hands: [string[], string[], string[]]) {
  const now = Date.now()
  const room = createRoom('TEST', 3, now, { mode, autoSevens: true })
  const seats = ['Aki','Ren','Mio'].map(n => join(room, n))
  const online = new Set(seats.map(s => s.playerId))
  const players = seats.map(s => authenticate(room, {type:'hello', playerToken:s.playerToken}))
  for (const player of players) command(room, player, {type:'ready', ready:true}, online)
  reconcile(room, online, now - COUNTDOWN_MS)
  reconcile(room, online, now)
  const game = room.game!
  game.hands = Object.fromEntries(seats.map(({ playerId }, i) => [playerId, hands[i]]))
  let update = () => {}
  await page.setViewportSize({width:844, height:390})
  await page.addInitScript(s => localStorage.setItem('7ladder:room:TEST', JSON.stringify(s)), seats[seat])
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    update = () => socket.send(JSON.stringify({type:'state',room:view(room,players[seat],online),now:Date.now()}))
    socket.onMessage(data => {
      const msg: ClientMessage = JSON.parse(data.toString())
      if (msg.type !== 'hello' && msg.type !== 'ping') command(room,players[seat],msg,online)
      update()
    })
  })
  return { room, game, online, players, update: () => update() }
}

for (const joker of [false, true]) {
  test(joker ? 'losing the last play to a joker overrides the bluff lock' : 'a bluff locks only the next optional ask, even across a reload', async ({ page }) => {
    const { room, game, online, players, update } = await setupHand(page, 'bluff', 0, [
      ['6S','KH'], ['3C','JOKER','5S','8C'], ['8H','AD'],
    ])
    const [a,b] = [...online]
    await page.goto('/play/TEST')
    const ask = page.getByRole('button',{name:'Ask for card',exact:true})
    await expect(ask).toHaveAccessibleDescription('Bluff')
    await ask.click()
    await expect(page.getByRole('heading',{name:'Waiting for a card'})).toBeVisible()
    await expect(ask).toHaveCount(0)
    expect(view(room,PUBLIC,online).request).toEqual({askerId:a,giverId:b})
    command(room,players[1],{type:'give',card:'3C',step:game.step,round:1},online)
    command(room,players[1],{type:'play',cards:joker?['JOKER','5S']:['8C'],step:game.step,round:1},online)
    command(room,players[2],{type:'play',cards:['8H'],step:game.step,round:1},online)
    update()
    await page.reload()
    if (joker) {
      await expect(ask).toBeEnabled()
      await expect(ask).toHaveAccessibleDescription('')
      await ask.click()
      await expect(page.getByRole('heading',{name:'Waiting for a card'})).toBeVisible()
    } else {
      await expect(ask).toBeDisabled()
      await expect(ask).toHaveAccessibleDescription('Bluffed last turn')
      const card = page.locator('.hand-card[data-card="6S"]')
      await card.click()
      await card.click()
      await expect(card).toHaveCount(0)
    }
    expect(game.bluffLocks).not.toContain(a)
  })
}

test('a card that comes back can be passed again in the same round', async ({ page }) => {
  const { room, game, online, players, update } = await setupHand(page, 'honest', 1, [
    ['KD','AS'], ['9S','3D'], [],
  ])
  const [a,b,c] = game.order
  game.places.push(c)
  command(room, players[0], {type:'ask', step:game.step, round:1}, online)
  await page.goto('/play/TEST')
  const three = page.locator('.hand-card[data-card="3D"]')
  await three.click()
  await three.click()
  await expect(three).toHaveCount(0)
  await page.getByRole('button', {name:'Ask for card', exact:true}).click()
  await expect(page.getByRole('heading', {name:'Waiting for a card'})).toBeVisible()
  command(room, players[0], {type:'give', card:'3D', step:game.step, round:1}, online)
  command(room, players[0], {type:'ask', step:game.step, round:1}, online)
  update()
  await expect(three).toBeVisible()
  await expect(page.locator('.gift-lock, #keep-note')).toHaveCount(0)
  await three.click()
  await three.click()
  await expect(three).toHaveCount(0)
  expect(game.gift).toMatchObject({card:'3D', askerId:a, giverId:b})
  expect(game.hands[a]).toContain('3D')
})

for (const mode of ['honest','bluff'] as const) {
  test(mode + ' protects the sole playable single even with a joker pair, then unlocks it for play', async ({ page }) => {
    const { room, game, online, players } = await setupHand(page, mode, 1, [
      ['KD', mode === 'bluff' ? '8D' : 'AS'], ['6S','JOKER','5S','3D'], ['8H','AD'],
    ])
    const [a,b] = game.order
    command(room, players[0], {type:'ask', step:game.step, round:1}, online)
    expect(view(room, players[0], online).me?.moves).toEqual([])
    expect(view(room, PUBLIC, online).request).toEqual({askerId:a, giverId:b})
    await page.goto('/play/TEST')
    const six = page.locator('.hand-card[data-card="6S"]')
    await expect(six).toHaveAccessibleName(/locked/i)
    await expect(six).toHaveAccessibleDescription('Keep the only card you can play on its own.')
    await page.reload()
    await expect(six.locator('.gift-lock')).toBeVisible()
    await expect(page.locator('#keep-note')).toBeVisible()
    await expect(page.locator('.hand-card[data-keep]')).toHaveCount(1)
    if (process.env.PREVIEW && mode === 'honest') {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '.tmp/giving-lock.png', animations: 'disabled' })
    }

    await six.click()
    await six.click()
    await six.press('Enter')
    await six.press('Enter')
    await expect(six).toHaveAttribute('aria-pressed', 'false')
    await six.press('ArrowRight')
    await expect(page.locator('.hand-card').nth(1)).toHaveAttribute('data-card', '6S')
    const box = (await six.boundingBox())!
    const x = box.x + box.width / 2
    await page.mouse.move(x, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, box.y - 30, {steps:4})
    await page.mouse.up()
    await expect(six).toHaveAttribute('aria-pressed', 'false')
    expect(game.gift).toBeNull()

    const five = page.locator('.hand-card[data-card="5S"]')
    await five.click()
    await five.click()
    await expect(five).toHaveCount(0)
    expect(game.gift?.card).toBe('5S')
    await expect(page.locator('#keep-note, .gift-lock')).toHaveCount(0)
    await six.click()
    await six.click()
    await expect(six).toHaveCount(0)
    expect(game.plays.at(-1)?.card).toBe('6S')
  })
}

for (const last of [true,false]) {
  test(last ? 'giving a playable last card counts as going out' : 'either of two playable singles can be a gift', async ({ page }) => {
    const { room, game, online, players } = await setupHand(page, 'bluff', 1, [
      ['KD','AS'], last ? ['6S'] : ['6S','6D'], ['8H','AD'],
    ])
    const [,b,c] = game.order
    command(room, players[0], {type:'ask', step:game.step, round:1}, online)
    await page.goto('/play/TEST')
    const six = page.locator('.hand-card[data-card="6S"]')
    await expect(six).toBeVisible()
    await expect(page.locator('#keep-note, .gift-lock')).toHaveCount(0)
    await six.click()
    await six.click()
    await expect(six).toHaveCount(0)
    expect(game.gift?.card).toBe('6S')
    expect(game.turnId).toBe(last ? c : b)
    expect(game.places).toEqual(last ? [b] : [])
  })
}
