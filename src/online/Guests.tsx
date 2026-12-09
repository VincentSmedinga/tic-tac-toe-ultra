import { useEffect, useRef, useState } from 'react'
import type { ClientMessage, StateMessage } from '../../shared/protocol.ts'
import { maxPlayers } from '../../shared/room.ts'
import { useText } from '../i18n/store.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { ARRIVAL_MS, nextRoundPlayers } from './guest-state.ts'

type Guest = NonNullable<StateMessage['guests']>[number]

interface GuestsProps {
  state: StateMessage
  send: (message: ClientMessage) => void
}

/**
 * "Kijken mee": the row of the guests of a room made by a house, by the board. The one who made the
 * room can invite a guest who has a shape to play from the next round, while the field takes one
 * more; somebody who said yes is told as playing from the next round.
 */
export function Guests({ state, send }: GuestsProps) {
  const t = useText()
  const guests = state.guests ?? []
  const next = nextRoundPlayers(state)
  if (guests.length === 0 && next.length === 0) return null
  const isOwner = state.players[0]?.id === state.you
  const shapes = new Set(state.players.flatMap(({ shape }) => (shape === undefined ? [] : [shape])))
  const room = state.players.length < maxPlayers(state.field)
  const canInvite = (guest: Guest) =>
    isOwner &&
    room &&
    guest.invited !== true &&
    guest.shape !== undefined &&
    !shapes.has(guest.shape)

  return (
    <div className="guests">
      {guests.length > 0 && (
        <ul className="guest-list" aria-label={t('guests.title')}>
          <li className="guest-title" aria-hidden="true">
            {t('guests.title')}
          </li>
          {guests.map((guest) => (
            <li key={guest.id} className="guest" data-you={guest.id === state.you || undefined}>
              {guest.shape === undefined ? (
                <span className="guest-shapeless" aria-hidden="true" />
              ) : (
                <ShapeIcon shape={guest.shape} size={20} decorative />
              )}
              <span>{guest.name}</span>
              {guest.invited === true && (
                <span className="guest-note">{t('house.person.invited')}</span>
              )}
              {canInvite(guest) && (
                <button
                  type="button"
                  className="guest-invite"
                  aria-label={t('guests.inviteLabel', { name: guest.name ?? '' })}
                  onClick={() => {
                    send({ type: 'invite-guest', guest: guest.id })
                  }}
                >
                  {t('guests.invite')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {next.map((player) => (
        <p key={player.id} className="guest-next">
          {player.id === state.you
            ? t('guests.youNext')
            : t('guests.next', { name: player.name ?? '' })}
        </p>
      ))}
    </div>
  )
}

/**
 * "<naam> kijkt mee", for a few seconds, when a guest comes in. The guests that were there when the
 * screen opened are not news, and neither is the one who reads it.
 */
export function GuestArrivals({ state }: { state: StateMessage }) {
  const t = useText()
  const guests = state.guests ?? []
  const key = guests.map(({ id }) => id).join(' ')
  const seen = useRef<Set<string> | null>(null)
  const [arrived, setArrived] = useState<string[]>([])

  useEffect(() => {
    const ids = key === '' ? [] : key.split(' ')
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const known = seen.current
    const fresh = guests.filter(({ id }) => !known.has(id) && id !== state.you)
    for (const id of ids) known.add(id)
    if (fresh.length === 0) return
    setArrived(fresh.map(({ name }) => name ?? ''))
    const timer = window.setTimeout(() => {
      setArrived([])
    }, ARRIVAL_MS)
    return () => {
      window.clearTimeout(timer)
    }
    // Only a change of who watches is news: `guests` is a new list with every state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <p className="message guest-arrived" role="status" hidden={arrived.length === 0}>
      {arrived.map((name) => t('guests.arrived', { name })).join(' ')}
    </p>
  )
}

/**
 * The invitation a guest has from the one who made the room: to play from the next round, with
 * "Speel mee" and "Nee, dank je".
 */
export function GuestInvitation({ state, send }: GuestsProps) {
  const t = useText()
  const mine = state.guests?.find((guest) => guest.id === state.you)
  if (mine?.invited !== true) return null
  const owner = state.players[0]?.name ?? ''
  return (
    <section className="choice choice-primary guest-invitation" aria-labelledby="guest-invited">
      <h3 id="guest-invited">{t('guests.invitation.title', { name: owner })}</h3>
      <p>{t('guests.invitation.body')}</p>
      <div className="actions">
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            send({ type: 'answer', yes: true })
          }}
        >
          {t('house.invited.yes')}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            send({ type: 'answer', yes: false })
          }}
        >
          {t('house.invited.no')}
        </button>
      </div>
    </section>
  )
}
