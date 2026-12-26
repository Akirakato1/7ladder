import { useSyncExternalStore } from 'react'
import type { RoomView } from '../shared/protocol'
import { SLIDE_MS, STAGGER_MS } from './table/layout'
import { createCueSequence, type Cue } from './effects/cues'
import bankUrl from './effects/table.wav?url'

// Each fresh page starts with sound enabled. A deliberate mute follows
// this tab through room navigation and rematches.
let muted = false
let context: AudioContext | undefined
let output: GainNode | undefined
let resuming: Promise<void> | undefined
const nextClip = createCueSequence()
let download: Promise<ArrayBuffer | null> | undefined
let bank: Promise<AudioBuffer | null> | undefined
let generation = 0
const active = new Set<AudioBufferSourceNode>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(fn => fn())
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
const state = () => muted ? 'muted' : context?.state === 'running' ? 'on' : 'locked'
export function useSound() { return useSyncExternalStore(subscribe, state) }

// Download and decode once, including on a TV that never gets a tap.
function preload() {
  return download ??= fetch(bankUrl).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)
}

function load(ctx: AudioContext) {
  if (!bank) {
    bank = preload().then(bytes => bytes && ctx.decodeAudioData(bytes)).catch(() => null)
    // A temporary loss of connectivity shouldn't silence a whole session.
    // Retry on a future gesture, never in a loop or during a burst of cues.
    void bank.then(buffer => {
      if (!buffer) window.setTimeout(() => { bank = download = undefined }, 3000)
    })
  }
  return bank
}

function unlock(gesture = true) {
  if (muted || !window.AudioContext) return
  try {
    if (!context) {
      const ctx = context = new AudioContext()
      output = ctx.createGain()
      output.connect(ctx.destination)
      ctx.onstatechange = notify
    }
    // An autoplay-blocked context can stay suspended indefinitely. Only
    // request a resume on an interaction, never queue a room's events on it.
    if (gesture && context.state !== 'running') {
      const attempt = resuming = context.resume().catch(() => {})
      // A disallowed resume may never resolve, even after a key event.
      // Stop holding subsequent cues once the first gesture is stale.
      window.setTimeout(() => { if (resuming === attempt) resuming = undefined }, 180)
    }
    void load(context)
    notify()
  } catch { /* Audio is optional on TVs without Web Audio support. */ }
}

export function cue(id: Cue, delayMs = 0, volume = 1, rate = 1) {
  const ctx = context
  if (!ctx || muted || document.hidden || !volume || (ctx.state !== 'running' && !resuming)) return
  const epoch = generation
  const due = performance.now() + delayMs
  void Promise.all([load(ctx), resuming]).then(([buffer]) => {
    if (!buffer || !output || muted || document.hidden || epoch !== generation || ctx.state !== 'running') return
    const remaining = due - performance.now()
    if (remaining < -180) return // Never replay a backlog after a slow first load.
    const { offsetMs, durationMs } = nextClip(id)
    const source = ctx.createBufferSource()
    source.playbackRate.value = rate
    const gain = ctx.createGain()
    gain.gain.value = volume
    source.buffer = buffer
    source.connect(gain).connect(output)
    active.add(source)
    source.onended = () => active.delete(source)
    source.start(ctx.currentTime + Math.max(0, remaining) / 1000, offsetMs / 1000, durationMs / 1000)
  })
}

export function toggleSound() {
  muted = state() === 'on'
  generation++
  if (!muted) unlock()
  if (output && context) {
    // Avoid clipping a sound mid-cycle or replaying scheduled landings on unmute.
    const now = context.currentTime
    output.gain.setTargetAtTime(muted ? 0 : 1, now, .005)
    if (muted) for (const source of active) source.stop(now + .035)
  }
  notify()
  if (!muted) cue('turn')
}

// Browsers that permit autoplay start immediately. For the rest, accept
// a tap, a key or a click-only TV remote. The speaker has its own handler.
export function listenForSound() {
  unlock(false)
  const activate = (event: Event) => {
    if ((context?.state !== 'running' || !bank) && !(event.target as Element)?.closest?.('.sound-switch')) unlock()
  }
  for (const event of ['pointerdown', 'touchend', 'keydown', 'click']) document.addEventListener(event, activate, true)
  document.addEventListener('click', event => {
    const button = (event.target as Element)?.closest?.('button, a')
    if (button && !button.matches('.sound-switch, .hand-card, .hand-sort button, .hand-feedback button')) cue('tap')
  }, true)
}

// Compare only consecutive frames on the same connection. Rejoining a room
// never replays its history or reveals whether another hand can play.
export function roomSounds(before: RoomView, next: RoomView) {
  if (muted || !context || next.paused || next.phase === 'ended') return
  const me = next.me?.id
  const board = !me || !!document.querySelector('.ladder-board')
  const dealt = before.round !== next.round
  if (dealt) cue('shuffle')
  const count = next.plays.length - (dealt ? 0 : before.plays.length)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const slide = reduced ? 0 : SLIDE_MS
  const stagger = reduced ? 0 : STAGGER_MS
  if (board && count > 0 && count <= 4) {
    if (reduced) cue('land')
    else {
      // The deal already has its own rustle. A player's flick also covers
      // their local slide when they have the compact board open.
      if (!dealt && (!me || next.plays[next.plays.length - 1]?.playerId !== me)) cue('slide')
      for (let i = 0; i < count; i++) cue('land', slide - 30 + i * stagger, 1 / Math.sqrt(count))
    }
  }
  const changed = before.step !== next.step || dealt
  // The private giver's knock and vibration are handled by useRequestAlert.
  if (changed && board && next.request && me !== next.request.askerId && me !== next.request.giverId) {
    cue(me ? 'request' : 'giveAlert')
  }
  const flight = !me && !reduced ? 320 : 0
  if (changed && next.lastGift && (board || me === next.lastGift.askerId)) cue('receive', flight)
  if (next.phase === 'finished' && before.phase !== 'finished') {
    cue('shuffle', slide + 60)
  } else if (next.phase === 'playing' && !next.request && (changed || before.paused) &&
    (board || me === next.turnId)) {
    const afterLanding = slide + (count - 1) * stagger + 155
    cue('turn', count > 0 && board ? afterLanding : next.lastGift ? flight + 235 : 80, me === next.turnId ? 1 : .4)
  }
  if (before.phase === 'lobby' && next.phase === 'lobby' && before.players.length !== next.players.length) cue('reorder')
}

// Pair the muted wooden tap with a short flurry of paper on each popper
// burst. Settle into a gentler loop after the first two bursts.
export function celebrationSounds() {
  let burst = 0
  const pop = () => {
    const level = burst < 2 ? 1 : .36
    cue('turn', 0, level, burst % 2 ? 1.32 : 1.12)
    cue('shuffle', 35, level * .8, 1.45)
    cue('tap', 110, level * .7, 1.5)
    burst++
  }
  pop()
  const timer = window.setInterval(pop, 1800)
  return () => window.clearInterval(timer)
}
