// tsx scripts/demo/audio.ts <recording-dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createCueSequence, SAMPLE_RATE, type Cue } from '../../src/effects/cues.ts'

const dir = process.argv[2]
if (!dir) throw new Error('Usage: tsx scripts/demo/audio.ts <recording-dir>')
const { duration, sounds }: {
  duration: number
  sounds: { t: number; id: Cue; volume?: number }[]
} = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'))

const rate = SAMPLE_RATE
const frames = Math.round(duration * rate)
const bytes = frames * 6 // Two 24-bit channels per frame
if (!Number.isFinite(duration) || frames < 1 || bytes + 36 > 0xffffffff || !Array.isArray(sounds)) {
  throw new Error('Expected an audio timeline with a valid duration in seconds and a sounds array.')
}

// Read the same edits and cycle through the same variations as the game.
const file = fileURLToPath(new URL('../../src/effects/table.wav', import.meta.url))
const pcm = execFileSync('ffmpeg', ['-v','error','-i',file,'-ac','1','-ar',String(rate),'-f','f32le','-'],
  { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
const bank = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
const nextClip = createCueSequence()
function samplesFor(id: Cue) {
  const { offsetMs, durationMs } = nextClip(id)
  return bank.subarray(offsetMs * rate / 1000, (offsetMs + durationMs) * rate / 1000)
}

const mix = new Float32Array(frames)
for (const { t, id, volume = 1 } of sounds) {
  if (!Number.isFinite(t) || !Number.isFinite(volume) || volume < 0) {
    throw new Error(`Invalid cue timing or volume for ${id} at ${t}s`)
  }
  const start = Math.round(t * rate)
  if (start >= frames || !volume) continue
  const samples = samplesFor(id)
  const end = Math.min(frames, start + samples.length)
  for (let i = Math.max(0, start); i < end; i++) mix[i] += samples[i - start] * volume
}

// One gain for the entire recording preserves the relative volume of each
// event. Leave at least 2 dB of peak headroom for subsequent AAC encoding.
let peak = 0
for (const x of mix) peak = Math.max(peak, Math.abs(x))
const gain = Math.min(2.5, .79 / peak)
const wav = Buffer.alloc(44 + bytes)
wav.write('RIFF', 0)
wav.writeUInt32LE(bytes + 36, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20) // PCM
wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(rate, 24)
wav.writeUInt32LE(rate * 6, 28)
wav.writeUInt16LE(6, 32)
wav.writeUInt16LE(24, 34)
wav.write('data', 36)
wav.writeUInt32LE(bytes, 40)
for (let i = 0; i < frames; i++) {
  const value = Math.round(mix[i] * gain * 8388607)
  wav.writeIntLE(value, 44 + 6 * i, 3)
  wav.writeIntLE(value, 47 + 6 * i, 3)
}
writeFileSync(join(dir, 'effects.wav'), wav)
console.log(`effects.wav • ${frames} stereo frames at ${rate} Hz • peak ${(100 * peak * gain).toFixed(1)}%`)
