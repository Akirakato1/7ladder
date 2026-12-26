import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../server/index'
import { MAX_JOIN_BODY } from '../server/avatar'

// Rejected requests should never reach a room object.
async function rejected(path: string, init: RequestInit, status: number) {
  const request = new Request('https://example.org/api/rooms' + path, init)
  const response = await worker.fetch(request, {} as never)
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(typeof (await response.json()).error, 'string')
}

test('the create endpoint forwards room settings along with the server-generated code', async () => {
  const settings = { mode: 'bluff', autoSevens: false }
  const request = new Request('https://example.org/api/rooms', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ seats: null, settings, code: 'CLIENT' }),
  })
  const env = { ROOMS: { getByName: (code: string) => ({
    async fetch(url: string, init: RequestInit) {
      const internal = new Request(url, init)
      assert.equal(internal.url, 'https://room/create')
      assert.match(code, /^[A-HJ-NP-Z]{4}$/)
      assert.deepEqual(await internal.json(), { code, seats: null, settings })
      return new Response(null, { status: 201 })
    },
  }) } }
  assert.equal((await worker.fetch(request, env as never)).status, 201)
})

test('only the app origin may initiate browser mutations or connect a socket', async () => {
  const headers = { origin: 'https://other.example', 'content-type': 'application/json' }
  await rejected('', { method: 'POST', headers, body: '{"seats":3}' }, 403)
  await rejected('/KJHP/ws', { headers: { ...headers, upgrade: 'websocket' } }, 403)
})

test('unknown routes, invalid codes and non-upgraded socket requests never allocate rooms', async () => {
  await rejected('/KJHP/create', { method: 'POST' }, 404)
  await rejected('/ABIO', {}, 404)
  await rejected('/KJHP/ws', {}, 426)
  await rejected('/KJHP/avatar/invalid', {}, 404)
})

test('the edge rejects malformed, oversized and non-JSON create or join requests', async () => {
  const json = { method: 'POST', headers: { 'content-type': 'application/json' } }
  await rejected('', { ...json, body: 'null' }, 400)
  await rejected('/KJHP/join', { ...json, body: 'oops' }, 400)
  await rejected('/KJHP/join', { ...json, body: JSON.stringify({ name: 'x'.repeat(4096) }) }, 413)
  await rejected('/KJHP/join', { ...json, body: 'x'.repeat(MAX_JOIN_BODY + 1) }, 413)
  await rejected('', { ...json, body: 'x'.repeat(1025) }, 413)
  await rejected('', { method: 'POST', body: '{"seats": 4}' }, 415)
})
