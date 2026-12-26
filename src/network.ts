import { useEffect, useRef, useState } from 'react'
import { CODE_PATTERN } from '../shared/protocol'
import type { ClientMessage, RoomSettings, RoomView, ServerMessage } from '../shared/protocol'
import { cue, roomSounds } from './sound'
import { vibrateOnRequest } from './vibration'

interface Credentials {
  hostToken?: string
  playerToken?: string
  playerId?: string
}

const storageKey = (code: string) => '7ladder:room:' + code
const recentKey = '7ladder:recent'

export function credentials(code: string): Credentials {
  try {
    return JSON.parse(localStorage.getItem(storageKey(code)) ?? '{}')
  } catch {
    return {}
  }
}

function remember(code: string, data: Credentials) {
  if (data.playerToken || data.hostToken) {
    localStorage.setItem(storageKey(code), JSON.stringify(data))
    localStorage.setItem(recentKey, code)
  } else {
    localStorage.removeItem(storageKey(code))
    if (localStorage.getItem(recentKey) === code) localStorage.removeItem(recentKey)
  }
}

export async function recentRoom() {
  const code = localStorage.getItem(recentKey)
  if (!code || !CODE_PATTERN.test(code)) return
  const stored = credentials(code)
  const room = await preview(code)
  if (room.phase === 'ended') return
  if (stored.playerToken && room.players.some(p => p.id === stored.playerId)) return { code, href: '/play/' + code }
  if (stored.hostToken && !room.hostPlayerId) return { code, href: '/board/' + code }
}

async function request<T>(path: string, data?: unknown): Promise<T> {
  if (data) {
    try {
      localStorage.setItem('7ladder:check', '1')
      localStorage.removeItem('7ladder:check')
    } catch {
      throw new Error('Allow site storage in this browser to keep your seat.')
    }
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12_000)
  try {
    const response = await fetch('/api/rooms' + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: controller.signal,
      cache: 'no-store',
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'The room is unavailable.')
    return result
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError || controller.signal.aborted)
      throw new Error('Couldn’t reach the room server. Check your connection and try again.')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export async function createRoom(seats: number | null, settings: RoomSettings) {
  const { code, hostToken } = await request<{ code: string; hostToken: string }>('', { seats, settings })
  remember(code, { hostToken })
  location.assign('/board/' + code)
}

export const preview = (code: string) => request<RoomView>('/' + code)

export async function joinRoom(code: string, name: string, avatar: string) {
  const previous = credentials(code)
  const player = await request<{ playerId: string; playerToken: string }>('/' + code + '/join', { name, avatar })
  remember(code, { hostToken: previous.hostToken, ...player })
  location.replace('/play/' + code)
}

// Resyncs and pause/resume keep the same round and step. Only signal the
// current request, once, when its giver has the hand in the foreground.
function useRequestAlert(room: RoomView | undefined) {
  const lastAlert = useRef<string | null>(null)
  const id = room?.phase === 'playing' && !room.paused && room.request && room.request.giverId === room.me?.id
    ? [room.code, room.round, room.step].join('/') : null
  useEffect(() => {
    if (!id || lastAlert.current === id) return
    function signal() {
      if (document.hidden || lastAlert.current === id) return
      lastAlert.current = id
      vibrateOnRequest()
      cue('giveAlert')
    }
    if (!document.hidden) return signal()
    document.addEventListener('visibilitychange', signal)
    return () => document.removeEventListener('visibilitychange', signal)
  }, [id])
}

export function useRoom(code: string, playing: boolean) {
  const [room, setRoom] = useState<RoomView>()
  const [status, setStatus] = useState<'connecting' | 'online' | 'offline' | 'expired' | 'removed'>('connecting')
  const [error, setError] = useState('')
  const [clockOffset, setOffset] = useState(0)
  const socket = useRef<WebSocket | null>(null)
  const leaving = useRef(false)
  useRequestAlert(status === 'online' ? room : undefined)

  useEffect(() => {
    let done = false
    let retry = 0
    let delay = 500
    let lastResponse = Date.now()
    let heartbeat = 0
    const { playerToken, hostToken } = credentials(code)

    function disconnect() {
      clearTimeout(retry)
      clearInterval(heartbeat)
      socket.current?.close()
      socket.current = null
    }

    function finish(reason: 'expired' | 'removed' | 'satOut') {
      done = true
      disconnect()
      if (reason !== 'satOut') setStatus(reason)
      setRoom(undefined)
      if (reason === 'expired') remember(code, {})
      else if (credentials(code).playerToken === playerToken) remember(code, { hostToken: credentials(code).hostToken })
      if (reason === 'satOut') return location.replace('/board/' + code)
      if (leaving.current) location.replace(hostToken ? '/board/' + code : '/')
    }

    function reconnect() {
      if (done) return
      disconnect()
      setStatus('offline')
      retry = window.setTimeout(connect, delay + Math.random() * 350)
      delay = Math.min(10_000, delay * 2)
    }

    function connect() {
      if (done) return
      disconnect()
      const url = new URL('/api/rooms/' + code + '/ws', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = socket.current = new WebSocket(url)
      let previous: RoomView | undefined
      lastResponse = Date.now()
      heartbeat = window.setInterval(() => {
        if (Date.now() - lastResponse > 32_000) reconnect()
        else if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}')
      }, 15_000)
      ws.onopen = () => {
        if (ws !== socket.current) return
        ws.send(JSON.stringify({ type: 'hello', playerToken: playing ? playerToken : undefined, hostToken }))
      }
      ws.onmessage = ({ data }) => {
        if (ws !== socket.current) return
        lastResponse = Date.now()
        const msg: ServerMessage = JSON.parse(data)
        switch (msg.type) {
          case 'state':
            if (previous) roomSounds(previous, msg.room)
            previous = msg.room
            delay = 500
            if (hostToken && msg.room.hostPlayerId && credentials(code).hostToken === hostToken) {
              const stored = credentials(code)
              remember(code, { playerToken: stored.playerToken, playerId: stored.playerId })
            }
            setOffset(msg.now - Date.now())
            setRoom(msg.room)
            setStatus('online')
            if (msg.room.phase === 'ended') {
              // The finished screen is self-contained. Keep it visible even
              // when the room's server-side idle timer eventually expires.
              done = true
              disconnect()
              try {
                if (localStorage.getItem(recentKey) === code) localStorage.removeItem(recentKey)
              } catch { /* Storage may be disabled on a public display. */ }
            }
            return
          case 'expired':
          case 'removed':
          case 'satOut':
            finish(msg.type)
            return
          case 'error':
            leaving.current = false
            setError(msg.error)
        }
      }
      ws.onclose = event => {
        if (ws !== socket.current) return
        if (event.code === 4005) return finish('satOut')
        if (event.code === 4003 || event.code === 4004) finish(event.code === 4003 ? 'removed' : 'expired')
        else reconnect()
      }
    }

    // iOS may suspend a tab without delivering a close event. Refresh the
    // session on wake instead of letting an apparently open socket stall play.
    function resume() {
      if (document.hidden || done || socket.current?.readyState === WebSocket.CONNECTING) return
      if (socket.current?.readyState !== WebSocket.OPEN || Date.now() - lastResponse > 20_000) {
        setStatus('connecting')
        connect()
      } else socket.current.send('{"type":"ping"}')
    }
    connect()
    window.addEventListener('online', resume)
    window.addEventListener('pagehide', disconnect)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      done = true
      disconnect()
      window.removeEventListener('online', resume)
      window.removeEventListener('pagehide', disconnect)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [code, playing])

  function send(message: ClientMessage) {
    if (status === 'online' && socket.current?.readyState === WebSocket.OPEN) {
      leaving.current = message.type === 'leave'
      setError('')
      socket.current.send(JSON.stringify(message))
    } else setError('Reconnecting. Try again in a moment.')
  }

  return { room, status, clockOffset, send, error, setError }
}

export type Send = (message: ClientMessage) => void
