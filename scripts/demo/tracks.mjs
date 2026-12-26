// node scripts/demo/tracks.mjs <recording-dir>
// Source timestamps are in seconds relative to the start of the shared timeline.
import { spawn, spawnSync } from 'node:child_process'
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const dir = process.argv[2]
if (!dir) throw new Error('Usage: node scripts/demo/tracks.mjs <recording-dir>')
const json = name => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8').trim())
const { duration, events } = json('timeline')
const fps = 30
const frames = Math.round(duration * fps)
if (!Number.isFinite(duration) || frames < 1) throw new Error('Invalid timeline duration')
const byTime = (a, b) => a.t - b.t
const cuts = events.filter(e => Number.isFinite(e.t) && Number.isInteger(e.who) && e.who >= 0 && e.who < 4)
  .sort(byTime)

const cameras = new Map()
for (const name of ['tv', 'p0', 'p1', 'p2', 'p3']) {
  const path = join(dir, name + '.mjpg')
  const bytes = statSync(path).size
  const index = json(name)
  if (!index.length || index.some(({ t, offset, size }) =>
    !Number.isFinite(t) || !Number.isSafeInteger(offset) || offset < 0 ||
    !Number.isSafeInteger(size) || size <= 0 || offset + size > bytes
  )) throw new Error('Invalid or empty camera index: ' + name)
  cameras.set(name, { path, index: index.sort(byTime) })
}

// A cursor per source lets the director return to a camera after a long cut
// without decoding skipped images. Each cursor retains just its current JPEG.
function* pictures(track) {
  const sources = new Map()
  let cut = 0
  let selected = 'p0'
  try {
    for (let frame = 0; frame < frames; frame++) {
      const time = frame / fps
      while (cut < cuts.length && cuts[cut].t <= time) selected = 'p' + cuts[cut++].who
      const name = track === 'director' ? selected : track
      let source = sources.get(name)
      if (!source) {
        const { path, index } = cameras.get(name)
        source = { fd: openSync(path, 'r'), index, i: 0 }
        sources.set(name, source)
      }
      const { fd, index } = source
      // A stable sort and <= take the final sample at duplicate timestamps.
      while (source.i + 1 < index.length && index[source.i + 1].t <= time) source.i++
      const sample = index[source.i]
      if (source.sample !== sample) {
        const image = Buffer.allocUnsafe(sample.size)
        let n = 0
        while (n < image.length) {
          const read = readSync(fd, image, n, image.length - n, sample.offset + n)
          if (!read) throw new Error('Unexpected end of ' + name + '.mjpg')
          n += read
        }
        source.image = image
        source.sample = sample
      }
      yield source.image
    }
  } finally {
    for (const { fd } of sources.values()) closeSync(fd)
  }
}

const base = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y']
const gpu = ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'hq', '-rc', 'constqp', '-qp', '13']
const cpu = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-threads', '4']
// A listed encoder can still fail if the GPU driver or hardware is missing.
const probe = spawnSync('ffmpeg', [...base, '-f', 'lavfi', '-i', 'color=s=390x844:r=30',
  '-frames:v', '2', ...gpu, '-pix_fmt', 'yuv420p', '-f', 'null', '-'], { windowsHide: true })
if (probe.error) throw probe.error

async function encode(name, codec) {
  const process = spawn('ffmpeg', [
    ...base, '-filter_threads', '2', '-threads', '2', '-f', 'mjpeg', '-framerate', String(fps),
    '-i', 'pipe:0', '-an', ...codec, '-g', '60', '-pix_fmt', 'yuv420p',
    // JPEG uses full range. Convert the levels as well as tagging the output.
    '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', join(dir, name + '.mp4'),
  ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
  let stderr = ''
  process.stderr.on('data', data => { stderr = (stderr + data).slice(-2000) })
  const closed = new Promise(resolve => process.once('close', resolve))
  process.once('error', error => { stderr = error.message })
  // Backpressure keeps memory bounded even for long recordings.
  const writeError = await pipeline(pictures(name), process.stdin).catch(error => error)
  const code = await closed
  if (code !== 0 || writeError) throw new Error(name + ': ' + (stderr || writeError?.message || 'FFmpeg failed'))
  console.log(`${name}.mp4 · ${frames} frames at ${fps} fps · ${codec[1]}`)
}

const jobs = process.argv.length > 3 ? process.argv.slice(3) : [...cameras.keys(), 'director']
async function worker() {
  while (jobs.length) {
    const name = jobs.shift()
    if (probe.status === 0) {
      try {
        await encode(name, gpu)
        continue
      } catch (error) {
        console.warn('Retrying on CPU', error.message)
      }
    }
    await encode(name, cpu)
  }
}
await Promise.all(Array.from({ length: 3 }, worker))
