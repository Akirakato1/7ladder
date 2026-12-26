import { expect, test, type Locator, type Page } from '@playwright/test'
import { createRoom, PUBLIC, view } from '../server/room'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const guide = (page: Page) => page.getByRole('dialog', { name: 'How to play', exact: true })
const modes = 'Honest / Bluff'

async function expectSection(dialog: Locator, name: string) {
  await expect(dialog.getByRole('tab', { selected: true })).toHaveAccessibleName(name)
  await expect(dialog.getByRole('tabpanel', { name, exact: true })).toBeVisible()
}

test('How to play starts on Setup and arrow keys move focus and content together', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/')
  await button(page, 'How to play').click()
  const dialog = guide(page)
  await expectSection(dialog, 'Setup')
  await expect(dialog.getByRole('tab')).toHaveCount(3)
  await dialog.getByRole('tab', { name: 'Setup' }).focus()
  for (const [key, section] of [['ArrowRight', 'Basic rules'], ['ArrowRight', modes], ['ArrowLeft', 'Basic rules']]) {
    await page.keyboard.press(key)
    await expectSection(dialog, section)
    await expect(dialog.getByRole('tab', { selected: true })).toBeFocused()
  }
  await button(dialog, 'Close').click()
  await expect(dialog).toBeHidden()
  await button(page, 'How to play').click()
  await expectSection(dialog, 'Setup')
})

test.describe('Phone guide', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  test('mode help opens over Create room and Escape preserves the unsent choices', async ({ page }) => {
    const submissions: unknown[] = []
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/rooms')
        submissions.push(request.postDataJSON())
    })
    await page.goto('/')
    await button(page, 'Create room').tap()
    const form = page.getByRole('dialog', { name: 'Create room' })
    await button(form, 'More players').tap()
    await button(form, 'Bluff').tap()
    const auto = form.getByRole('switch', { name: 'Auto-play sevens' })
    await auto.tap()
    const shortcut = button(form, 'Explain game modes')
    await expect(shortcut).toHaveAttribute('type', 'button')
    await shortcut.tap()
    const dialog = guide(page)
    await expectSection(dialog, modes)
    for (const name of ['Setup', 'Basic rules', modes]) {
      const tab = dialog.getByRole('tab', { name, exact: true })
      await expect(tab).toBeInViewport({ ratio: 0.98 })
      await tab.tap()
      await expectSection(dialog, name)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(form).toBeVisible()
    await expect(form).toContainText('5 players')
    await expect(button(form, 'Bluff')).toHaveAttribute('aria-pressed', 'true')
    await expect(auto).not.toBeChecked()
    expect(submissions).toHaveLength(0)
    await button(form, 'Create room').tap()
    await page.waitForURL(/\/board\/[A-Z]{4}$/)
    expect(submissions).toEqual([{ seats: 5, settings: { mode: 'bluff', autoSevens: false } }])
  })
})

test('the read-only lobby summary also links directly to the modes section', async ({ page }) => {
  const room = createRoom('TEST', 4, Date.now(), { mode: 'bluff', autoSevens: false })
  await page.routeWebSocket('**/api/rooms/TEST/ws', socket => {
    socket.onMessage(() => socket.send(JSON.stringify({ type: 'state', room: view(room, PUBLIC, new Set()), now: Date.now() })))
  })
  await page.goto('/board/TEST')
  const summary = page.getByRole('group', { name: 'Room settings' })
  await expect(summary).toContainText('Bluff')
  await button(summary, 'Explain game modes').click()
  await expectSection(guide(page), modes)
  const panel = guide(page).getByRole('tabpanel')
  await expect(panel.getByRole('listitem')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [[320, 568], [568, 320], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  }
  await button(guide(page), 'Close').click()
  await expect(summary).toContainText('Manual 7s')
  await expect(summary.getByRole('switch')).toHaveCount(0)
})
