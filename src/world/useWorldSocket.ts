import { useCallback, useEffect, useRef, useState } from 'react'
import { parseWorldServerMessage } from '../../shared/world-protocol.ts'
import type { WorldClientMessage, WorldState } from '../../shared/world-protocol.ts'
import { RECONNECT_DELAYS_MS } from '../online/useRoom.ts'

/** Opens the socket of a world; another one in a test. */
export type CreateWorldSocket = (id: string) => WebSocket

export const browserWorldSocket: CreateWorldSocket = (id) => {
  const url = new URL(`/api/worlds/${encodeURIComponent(id)}/ws`, window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(url)
}

export interface WorldSocket {
  /** What the world said last; null until it has said something. */
  state: WorldState | null
  /** The number of the connection that said it, counting from 0: a state of a later one is newer than anything an earlier one began. */
  generation: number
  /** The number of the connection that is open or being made now: what a battle that begins now is older than a state of a later one. */
  connection: number
  /** The connection was there and is gone: it is being tried again. */
  lost: boolean
  send: (message: WorldClientMessage) => void
}

/**
 * The socket of a world played together (docs/architecture/world.md, Together): it joins with the
 * browser's token, which makes a player there, and keeps what the world says. A lost connection
 * comes back by itself, like a room's: after a wait that grows, and at once when the phone is awake
 * or the network is back. Without `enabled` it does nothing: a world played alone needs no socket.
 */
export function useWorldSocket(
  id: string,
  token: string,
  enabled: boolean,
  createSocket: CreateWorldSocket = browserWorldSocket,
): WorldSocket {
  const [told, setTold] = useState<{ state: WorldState; generation: number } | null>(null)
  const [connection, setConnection] = useState<'connecting' | 'open' | 'closed'>('connecting')
  const [attempt, setAttempt] = useState(0)
  const socketRef = useRef<WebSocket | null>(null)
  const failures = useRef(0)

  useEffect(() => {
    if (!enabled) return
    const session = { active: true }
    const socket = createSocket(id)
    socketRef.current = socket
    socket.onopen = () => {
      if (!session.active) return
      failures.current = 0
      setConnection('open')
      const join: WorldClientMessage = { type: 'join', token }
      socket.send(JSON.stringify(join))
    }
    socket.onmessage = (event) => {
      if (!session.active) return
      const message = parseWorldServerMessage(event.data)
      // An error answers something this screen asked (a challenge that is over): the state says more.
      if (message?.type === 'state') setTold({ state: message, generation: attempt })
    }
    socket.onclose = () => {
      if (session.active) setConnection('closed')
    }
    return () => {
      session.active = false
      socket.close()
      socketRef.current = null
    }
  }, [id, token, enabled, createSocket, attempt])

  useEffect(() => {
    if (!enabled || connection !== 'closed') return
    const tryAgain = () => {
      stop()
      setConnection('connecting')
      setAttempt((value) => value + 1)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') tryAgain()
    }
    const delay =
      RECONNECT_DELAYS_MS[Math.min(failures.current, RECONNECT_DELAYS_MS.length - 1)] ?? 8000
    failures.current += 1
    const timer = window.setTimeout(tryAgain, delay)
    const stop = () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', tryAgain)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', tryAgain)
    return stop
  }, [enabled, connection])

  const send = useCallback((message: WorldClientMessage) => {
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }, [])

  // Lost is a connection that was there, or one that could not be made at all.
  const lost = enabled && (connection === 'closed' || (connection === 'connecting' && attempt > 0))
  return {
    state: told?.state ?? null,
    generation: told?.generation ?? 0,
    connection: attempt,
    lost,
    send,
  }
}
