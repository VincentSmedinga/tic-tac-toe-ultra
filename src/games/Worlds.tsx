import { useEffect, useId, useMemo, useState } from 'react'
import type { ListedWorld } from '../../shared/world-protocol.ts'
import type { World } from '../../shared/world/rules.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { Link } from '../online/Link.tsx'
import { worldPath } from '../online/route.ts'
import { fieldLabel } from '../play/field.ts'
import { countryName } from '../world/countryNames.ts'
import type { MapGeometry } from '../world/geometry.ts'
import { Hearts } from '../world/Hearts.tsx'
import { loadWorldMap } from '../world/loadMap.ts'
import { viewWorld } from '../world/view.ts'
import { WorldMini } from '../world/WorldMini.tsx'
import { WORLD_MAP } from '../world/worldMap.ts'

interface WorldsProps {
  /** The worlds of this browser, as the server lists them: the one changed last first. */
  worlds: readonly ListedWorld[]
  /** Where the map to draw comes from, when it isn't the app's own file. */
  loadMap?: () => Promise<MapGeometry>
}

/**
 * "Werelden" on Spellen: a card per world of this browser, the ones that are going first and then
 * the ones that ended, each the one changed last first. Nothing is shown without a world, and the
 * map is only fetched when there is one: until it is there a card shows its words.
 */
export function Worlds({ worlds, loadMap = loadWorldMap }: WorldsProps) {
  const t = useText()
  const title = useId()
  const [geometry, setGeometry] = useState<MapGeometry | null>(null)
  const any = worlds.length > 0

  useEffect(() => {
    if (!any) return
    let current = true
    loadMap().then(
      (loaded) => {
        if (current) setGeometry(loaded)
      },
      // Without the map the cards still say everything.
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [any, loadMap])

  if (!any) return null
  const sorted = [
    ...worlds.filter(({ status }) => status === 'going'),
    ...worlds.filter(({ status }) => status !== 'going'),
  ]
  return (
    <section
      className="worlds"
      aria-labelledby={title}
      data-many={sorted.length > 1 ? '' : undefined}
    >
      <h2 id={title}>{t('worlds.title')}</h2>
      <ul className="world-items">
        {sorted.map((world) => (
          <li key={world.id}>
            <WorldItem world={world} geometry={geometry} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The world of the rules, as far as a card knows it: who holds what, without the battles. */
function worldOf(listed: ListedWorld): World {
  const { width, height, winLength, outline } = listed.field
  return {
    field: { width, height, winLength, ...(outline === undefined ? {} : { outline }) },
    players: listed.players,
    owners: listed.owners,
    battles: [],
    fights: [],
    startedAt: listed.startedAt,
    endedAt: listed.endedAt,
    winner: null,
  }
}

/**
 * One world: a small map of who holds what, where you began or who you play with, your countries
 * and the field, your lives, and "Verder spelen", or how it ended with "Bekijk". The whole card is
 * one link to the world, named by its words.
 */
function WorldItem({ world, geometry }: { world: ListedWorld; geometry: MapGeometry | null }) {
  const t = useText()
  const { day, list } = useFormat()
  const model = useMemo(() => worldOf(world), [world])
  const states = useMemo(() => viewWorld(model, WORLD_MAP, world.you).states, [model, world.you])
  const you = world.players.find(({ id }) => id === world.you)
  const others = world.players.filter(({ id }) => id !== world.you)
  const all = Object.keys(world.owners).length
  const from = t('world.setup.yours.from', { country: countryName(t, you?.country ?? '') })
  const countries = t('world.count', { have: you?.countries ?? 0, all })
  const going = world.status === 'going'
  const summary = going
    ? t('worlds.going', { countries, field: fieldLabel(t, model.field) })
    : t('worlds.ended', { countries, date: day(world.endedAt ?? world.changedAt) })
  return (
    <Link to={worldPath(world.id)} className="game-item world-item">
      <span className="world-item-map">
        {geometry && you && <WorldMini geometry={geometry} states={states} shape={you.shape} />}
      </span>
      {/* The spaces between the parts keep the words apart in the name of the link. */}
      <span className="world-item-words">
        <span className="world-item-title">
          {others.length === 0 ? from : t('worlds.with', { names: list(others.map(nameOf)) })}
        </span>{' '}
        {!going && (
          <>
            <strong>
              {world.status === 'won' && you?.countries === all
                ? t('worlds.won')
                : t('worlds.over')}
            </strong>{' '}
          </>
        )}
        {others.length > 0 && (
          <>
            <span className="world-item-sub">
              {t('worlds.you', { country: countryName(t, you?.country ?? '') })}
            </span>{' '}
          </>
        )}
        <span className="world-item-sub">{summary}</span>{' '}
        {going && (
          <>
            <Hearts left={you?.lives ?? 0} />{' '}
          </>
        )}
        <span className="button world-item-action">
          {going ? t('world.setup.yours.continue') : t('worlds.view')}
        </span>
      </span>
    </Link>
  )
}

function nameOf({ name }: { name: string }): string {
  return name
}
