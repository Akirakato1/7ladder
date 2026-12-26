import assert from 'node:assert/strict'
import test from 'node:test'
import { AVATARS, MAX_AVATAR_BYTES } from '../shared/avatar'
import { parseAvatar } from '../server/avatar'
import { createRoom, join, PUBLIC, view } from '../server/room'
import { photo } from './photo-fixture.mjs'

const jpeg = Buffer.from(photo.split(',')[1], 'base64')
const dataURL = (bytes: Buffer) => 'data:image/jpeg;base64,' + bytes.toString('base64')

test('preset slugs are allowlisted and photos are served separately from snapshots', () => {
  for (const preset of AVATARS) assert.equal(parseAvatar(preset), preset)
  const room = createRoom('KJHP', 3, Date.now())
  join(room, 'Ada')
  join(room, 'Bo', 'snake')
  const uploaded = join(room, 'Cy', photo)
  assert.deepEqual(Buffer.from(uploaded.photo!), jpeg)
  const board = view(room, PUBLIC, new Set())
  assert.deepEqual(board.players.map(p => p.avatar), ['grey', 'snake', '/api/rooms/KJHP/avatar/' + uploaded.playerId])
  assert.ok(!JSON.stringify(room).includes('base64'))
})

test('JPEG size limits are measured on decoded bytes and camera metadata is stripped', () => {
  function withMetadata(total: number) {
    const size = total - jpeg.length
    const metadata = Buffer.alloc(size, 1)
    metadata.writeUInt16BE(0xffe1, 0)
    metadata.writeUInt16BE(size - 2, 2)
    return dataURL(Buffer.concat([jpeg.subarray(0, 2), metadata, jpeg.subarray(2)]))
  }
  assert.deepEqual(parseAvatar(withMetadata(MAX_AVATAR_BYTES)), new Uint8Array(jpeg))
  assert.throws(() => parseAvatar(withMetadata(MAX_AVATAR_BYTES + 1)))
})

test('invalid avatars never reserve a seat, including oversized dimensions and truncated image data', () => {
  const room = createRoom('KJHP', null, Date.now())
  const offset = jpeg.indexOf(Buffer.from([0xff, 0xc0]))
  const large = Buffer.from(jpeg)
  large.writeUInt16BE(161, offset + 5)
  const wide = Buffer.from(jpeg)
  wide.writeUInt16BE(161, offset + 7)
  for (const input of [
    '', 'owl', '/avatar/fake', null, {}, 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,A$@!',
    dataURL(Buffer.from('<svg/>')), dataURL(large), dataURL(wide), dataURL(jpeg.subarray(0, -2)),
    dataURL(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), dataURL(Buffer.concat([jpeg, Buffer.from('extra')])),
  ]) assert.throws(() => join(room, 'Ada', input), /avatar/)
  assert.equal(room.players.length, 0)
})
