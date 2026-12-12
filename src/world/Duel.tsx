import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { replayGame } from '../../shared/game/index.ts'
import type { StateMessage } from '../../shared/protocol.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { getName, sanitizeName } from '../online/identity.ts'
import { OnlineGame } from '../online/OnlineGame.tsx'
import { isStarted } from '../online/started.ts'
import { browserDeps, useRoom } from '../online/useRoom.ts'
import type { RoomDeps } from '../online/useRoom.ts'
import { countryName } from './countryNames.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { SquireQuestion } from './SquireQuestion.tsx'
import { useFocusWhenAnswered } from './useFocusWhenAnswered.ts'
import type { Naming } from './useNaming.ts'
import './Battle.css'

/** A battle between two players of a world, which is played in a room of its own. */
export interface DuelInfo {
  /** The code of the battle's room. */
  readonly room: string
  readonly country: CountryCode
  /** Whether you are the one who attacks; otherwise you defend. */
  readonly attacking: boolean
  /** What the other player is called. */
  readonly other: string
}

/** The question after a won duel, once the world has given you the country. */
export interface DuelSquire {
  /** Your shape in the world. */
  readonly shape: ShapeId
  readonly naming?: Naming | undefined
  readonly onName: (country: CountryCode) => void
}

interface DuelProps {
  duel: DuelInfo
  token: string
  onBack: () => void
  /** Given when the country is yours and can be a squire, or has just become one. */
  squire?: DuelSquire | undefined
  deps?: RoomDeps
}

/** How the battle ended for the player who reads it, in the words of the issue. */
function resultText(t: Text, state: StateMessage, { country, attacking, other }: DuelInfo): string {
  const land = countryName(t, country)
  if (state.lost !== undefined) {
    return state.lost === state.you
      ? t('world.duel.awayYou')
      : t('world.duel.away', { name: other })
  }
  const replayed = state.config ? replayGame(state.config, state.moves) : null
  const status = replayed?.ok ? replayed.state.status : null
  if (status?.kind !== 'won') return t('world.result.draw')
  const mine = state.players.find(({ id }) => id === state.you)?.shape
  const won = status.winner === mine
  if (attacking) {
    return won
      ? t('world.result.won', { country: land })
      : t('world.result.holds', { name: other, country: land })
  }
  return won
    ? t('world.result.held', { country: land })
    : t('world.result.conquered', { name: other, country: land })
}

/** The end of the battle: what it means for the world, and the way back to the map. */
function End({
  text,
  onBack,
  question,
}: {
  text: string
  onBack: () => void
  question: (onAnswered: () => void) => ReactNode
}) {
  const t = useText()
  const [back, onAnswered] = useFocusWhenAnswered()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="world-result">
      <div role="status" aria-atomic="true">
        <h2 ref={title} tabIndex={-1}>
          {text}
        </h2>
      </div>
      {question(onAnswered)}
      <div className="game-actions">
        <button type="button" ref={back} className="rematch" onClick={onBack}>
          {t('world.result.toMap')}
        </button>
      </div>
    </div>
  )
}

/**
 * A battle against another player of the world (issue #159): the game of the room the world made
 * for it, titled with the country it is for, and at its end what it means for the world and the
 * way back to the map. The world hears the result from the room itself.
 */
export function Duel({ duel, token, onBack, squire, deps = browserDeps }: DuelProps) {
  const t = useText()
  // "Nu niet", so that the question isn't asked again.
  const [declined, setDeclined] = useState(false)
  // The room has both seats and their shapes already: the token says which one is yours.
  const [identity] = useState(() => ({ token, name: sanitizeName(getName()), shape: null }))
  const { state, problem, connection, send } = useRoom(duel.room, identity, deps)
  const title = t('world.battle.title', { country: countryName(t, duel.country) })

  if (state && isStarted(state)) {
    return (
      <OnlineGame
        state={state}
        send={send}
        connected={connection === 'open'}
        banner={
          connection === 'open' ? undefined : (
            <p className="message" role="status">
              {t('world.lost')}
            </p>
          )
        }
        battle={{
          title,
          end: (
            <End
              text={resultText(t, state, duel)}
              onBack={onBack}
              question={(onAnswered) =>
                squire && (
                  <SquireQuestion
                    country={duel.country}
                    shape={squire.shape}
                    naming={squire.naming}
                    onName={squire.onName}
                    declined={declined}
                    onDecline={() => {
                      setDeclined(true)
                    }}
                    onAnswered={onAnswered}
                  />
                )
              }
            />
          ),
        }}
      />
    )
  }

  // The room is gone (the battle is over and was cleared away) or doesn't take this browser.
  const gone = problem !== null && problem !== 'unreachable'
  return (
    <section className="world-end-page" aria-label={title}>
      <div className="world-result" role={gone ? 'alert' : 'status'}>
        <h2>{title}</h2>
        <p>{t(gone ? 'world.duel.gone' : 'world.duel.opening')}</p>
        {gone && (
          <div className="game-actions">
            <button type="button" className="rematch" onClick={onBack}>
              {t('world.result.toMap')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
