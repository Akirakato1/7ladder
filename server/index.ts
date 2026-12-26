import { CODE_PATTERN } from '../shared/protocol'
import { MAX_JOIN_BODY } from './avatar'
import { json } from './response'

export { GameRoom } from './game-room'

interface Env {
  ROOMS: DurableObjectNamespace
}

function codeForRoom() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => letters[n % letters.length]).join('')
}

// Parse the tiny create/join payloads at the edge before activating a room.
async function readBody(request: Request, limit = 1024) {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return json({ error: 'Send JSON.' }, 415)
  }
  const reader = request.body?.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > limit) {
      await reader.cancel()
      return json({ error: 'Request too large.' }, 413)
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    const body: unknown = JSON.parse(text + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>
  } catch { /* malformed JSON */ }
  return json({ error: 'Invalid request.' }, 400)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const origin = request.headers.get('origin')
    if (origin !== null && origin !== url.origin) return json({ error: 'Invalid origin.' }, 403)

    const post = request.method === 'POST'
    if (post && url.pathname === '/api/rooms') {
      const body = await readBody(request)
      if (body instanceof Response) return body
      // Claim each code inside its own serialized object. A collision can never
      // overwrite an existing room, even with simultaneous create requests.
      for (let i = 0; i < 5; i++) {
        const code = codeForRoom()
        const response = await env.ROOMS.getByName(code).fetch('https://room/create', {
          method: 'POST', body: JSON.stringify({ code, seats: body.seats, settings: body.settings }),
        })
        if (response.status !== 409) return response
      }
      return json({ error: 'Unable to reserve a room. Try again.' }, 503)
    }
    const match = /^\/api\/rooms\/([^/]+)(?:\/(ws|join|avatar\/[a-f0-9-]{36}))?$/.exec(url.pathname)
    if (!match || !CODE_PATTERN.test(match[1])) return json({ error: 'Room not found.' }, 404)
    const [, code, action] = match
    if (post && action === 'join') {
      const body = await readBody(request, MAX_JOIN_BODY)
      if (body instanceof Response) return body
      if (typeof body.name === 'string' && body.name.length > 1024) return json({ error: 'Request too large.' }, 413)
      return env.ROOMS.getByName(code).fetch('https://room/join', {
        method: 'POST', body: JSON.stringify({ name: body.name, avatar: body.avatar }),
      })
    }
    if (request.method === 'GET' && action !== 'join') {
      if (action === 'ws' && request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'WebSocket required.' }, 426)
      }
      return env.ROOMS.getByName(code).fetch(request)
    }
    return json({ error: 'Unknown endpoint.' }, 404)
  },
} satisfies ExportedHandler<Env>
