import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { WorldView } from '../../shared/world-protocol.ts'
import { worldDays } from '../../shared/world/rules.ts'
import type { Owner } from '../../shared/world/rules.ts'
import { useText } from '../i18n/store.ts'
import { navigate } from '../online/route.ts'
import { countryName } from './countryNames.ts'
import { useShapeNames } from '../shapes/names.ts'
import { startNewWorld, worldOf } from './model.ts'
import { WORLD_MAP } from './worldMap.ts'
import './Battle.css'

interface WorldEndProps {
  view: WorldView
  /** Opens the map of the world, to look at it. */
  onLook?: () => void
  /** Opens the replay of the last battle. */
  onReplay?: () => void
}

/**
 * The end of a world, which is won (every country is yours) or over (your lives are gone, and
 * whoever took the last one has all your countries). In a world played together it is also the end
 * for one player while the others go on, and it says who won. It says so in a polite status and
 * takes the focus, and offers a new world and the way to Spellen.
 */
export function WorldEnd({ view, onLook, onReplay }: WorldEndProps) {
  const t = useText()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])

  const won = view.winner !== null && view.winner === view.you
  const shapes = useShapeNames()
  const nameOf = (owner: Owner | undefined) => {
    if (owner?.kind === 'bot') return countryName(t, owner.country)
    const player = view.players.find(({ id }) => id === owner?.id)
    if (!player) return ''
    return player.name === '' ? shapes.title(player.shape) : player.name
  }
  // Who took your last life: the other side of the last battle you lost.
  const lost = view.battles.findLast(
    ({ attacker, defender, result }) =>
      (attacker === view.you && result === 'defender') ||
      (defender.kind === 'player' && defender.id === view.you && result === 'attacker'),
  )
  const taker = nameOf(
    lost?.attacker === view.you ? lost?.defender : { kind: 'player', id: lost?.attacker ?? '' },
  )
  const me = view.players.find(({ id }) => id === view.you)
  const days = worldDays(worldOf(view), view.endedAt ?? 0)
  const all = WORLD_MAP.length
  let text: string
  if (view.you === undefined) {
    // Somebody who looks at a world that isn't theirs: nothing of it is theirs to say.
    text = t('world.error.over')
  } else if (won) {
    text = days === 0 ? t('world.end.wonToday', { all }) : t('world.end.won', { all, count: days })
  } else if (view.winner !== null) {
    text = t('world.end.wonBy', { name: nameOf({ kind: 'player', id: view.winner }) })
  } else if (me !== undefined && me.lives > 0) {
    // Out with lives left: somebody conquered your last country.
    text = t('world.end.noCountries')
  } else {
    text = t('world.end.over', { country: taker })
  }

  const actions: ReactNode = (
    <>
      <button type="button" className="rematch" onClick={startNewWorld}>
        {t('world.end.new')}
      </button>
      <button
        type="button"
        className="rematch rematch-quiet"
        onClick={() => {
          navigate('/spellen')
        }}
      >
        {t('world.end.toGames')}
      </button>
      {onReplay && (
        <button type="button" className="rematch rematch-quiet" onClick={onReplay}>
          {t('world.result.replay')}
        </button>
      )}
      {onLook && (
        <button type="button" className="rematch rematch-quiet" onClick={onLook}>
          {t('world.end.look')}
        </button>
      )}
    </>
  )

  return (
    <div className="world-result world-end" data-end={won ? 'won' : 'over'}>
      <div role="status" aria-atomic="true">
        <h2 ref={heading} tabIndex={-1}>
          {text}
        </h2>
      </div>
      <div className="game-actions">{actions}</div>
    </div>
  )
}
