import { AVATARS, MAX_AVATAR_BYTES, type Preset } from '../shared/avatar'
import { RuleError } from './rules'

const PREFIX = 'data:image/jpeg;base64,'
export const MAX_JOIN_BODY = 1024 + Math.ceil(MAX_AVATAR_BYTES / 3) * 4

function invalid(): never {
  throw new RuleError('Choose an avatar or a JPEG photo up to 160 × 160 pixels and 12 KB.')
}

// Parse JPEG marker lengths, including stuffed bytes in entropy-coded scans.
// Accept canvas-style baseline/progressive JPEGs, stripping comments, EXIF and
// other application metadata. Never serve the submitted data URL verbatim.
function readJpeg(data: Uint8Array) {
  if (data[0] !== 0xff || data[1] !== 0xd8) invalid()
  const result = new Uint8Array(data.length)
  let output = 0
  let offset = 2
  let keepFrom = 0
  let frame = false
  let quantization = false
  let huffman = false
  let scan = false
  const word = (i: number) => data[i] * 256 + data[i + 1]
  while (offset < data.length) {
    const start = offset
    if (data[offset++] !== 0xff) invalid()
    const marker = data[offset++]
    if (marker === 0xd9) {
      if (!scan || offset !== data.length) invalid()
      result.set(data.subarray(keepFrom), output)
      return result.slice(0, output + data.length - keepFrom)
    }
    const length = word(offset)
    const end = offset + length
    if (!(length >= 2 && end <= data.length)) invalid()
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      result.set(data.subarray(keepFrom, start), output)
      output += start - keepFrom
      keepFrom = end
    } else if (marker === 0xc0 || marker === 0xc2) {
      const components = data[offset + 7]
      if (frame || length !== 8 + 3 * components || data[offset + 2] !== 8 ||
        ![1, 3].includes(components) || ![word(offset + 3), word(offset + 5)].every(n => n > 0 && n <= 160)) invalid()
      frame = true
    } else if (marker === 0xdb && length >= 67) quantization = true
    else if (marker === 0xc4 && length >= 20) huffman = true
    else if (marker === 0xda) {
      if (!frame || !quantization || !huffman || length < 8 || length !== 6 + 2 * data[offset + 2]) invalid()
      scan = true
      offset = end
      while (offset < data.length) {
        if (data[offset] !== 0xff) offset++
        else if (data[offset + 1] === 0 || (data[offset + 1] >= 0xd0 && data[offset + 1] <= 0xd7)) offset += 2
        else break
      }
      if (offset === end) invalid()
      continue
    } else if (marker !== 0xdd || length !== 4) invalid()
    offset = end
  }
  return invalid()
}

export function parseAvatar(input: unknown = AVATARS[0]) {
  if (typeof input !== 'string') invalid()
  if (AVATARS.includes(input as Preset)) return input as Preset
  if (!input.startsWith(PREFIX)) invalid()
  const encoded = input.slice(PREFIX.length)
  if (encoded.length > Math.ceil(MAX_AVATAR_BYTES / 3) * 4 || encoded.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) invalid()
  const raw = atob(encoded)
  if (raw.length > MAX_AVATAR_BYTES) invalid()
  return readJpeg(Uint8Array.from(raw, c => c.charCodeAt(0)))
}
