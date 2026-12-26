import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCueSequence, SAMPLE_RATE, type Cue } from '../src/effects/cues'
import regions from '../src/effects/regions.json'

test('the sound bank contains isolated, non-clipping 48 kHz samples with silent cut points', () => {
  const wav = readFileSync(new URL('../src/effects/table.wav', import.meta.url))
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(24), SAMPLE_RATE)
  assert.equal(wav.readUInt16LE(34), 24)
  const data = wav.indexOf('data') + 8
  assert.ok(data >= 44)
  const samples = wav.subarray(data, data + wav.readUInt32LE(data - 4))
  let lastEnd = 0
  const boundaries = Object.values(regions).flat().sort(([a], [b]) => a - b)
  for (const [offset, duration] of boundaries) {
    const start = offset * SAMPLE_RATE / 1000 * 3
    const end = (offset + duration) * SAMPLE_RATE / 1000 * 3
    assert.ok(start >= lastEnd && end <= samples.length)
    assert.equal(samples.readIntLE(start, 3), 0)
    assert.equal(samples.readIntLE(end - 3, 3), 0)
    let peak = 0
    for (let i = start; i < end; i += 3) peak = Math.max(peak, Math.abs(samples.readIntLE(i, 3)))
    assert.ok(peak > 0 && peak < 0x7fffff)
    lastEnd = end
  }
})

test('repeating an action rotates just its own takes', () => {
  const next = createCueSequence()
  for (const id of Object.keys(regions) as Cue[]) {
    for (const [offsetMs, durationMs] of regions[id]) {
      assert.deepEqual(next(id), { offsetMs, durationMs })
    }
  }
  assert.deepEqual(next('land'), createCueSequence()('land'))
  assert.deepEqual(next('tap'), createCueSequence()('tap'))
})
