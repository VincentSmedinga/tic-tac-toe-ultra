import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FieldSettings } from '../../shared/room.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { DEFAULT_WORLD_FIELD, isWorldField } from '../../shared/world/rules.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { startDifficulty } from '../../shared/world/start.ts'
import { useText } from '../i18n/store.ts'
import {
  clearLastWorld,
  getLastWorld,
  getShape,
  getToken,
  setLastWorld,
} from '../online/identity.ts'
import { navigate, worldPath } from '../online/route.ts'
import { FieldPicker } from '../play/FieldPicker.tsx'
import { ShapePicker } from '../play/ShapePicker.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { worldApi } from './api.ts'
import type { WorldApi } from './api.ts'
import { countryName } from './countryNames.ts'
import { Hearts } from './Hearts.tsx'
import { loadWorldMap } from './loadMap.ts'
import type { LoadMap } from './loadMap.ts'
import { EasierChoice } from './EasierChoice.tsx'
import { MapPicker } from './MapPicker.tsx'
import { START_NAMES } from './startNames.ts'
import { WorldScreen } from './WorldScreen.tsx'
import './WorldSetup.css'

export interface WorldSetupProps {
  api?: WorldApi
  /** The maps to draw, when they aren't the real ones fetched from the build (a test or a story). */
  load?: LoadMap
}

/** How many countries a player holds in a world. */
function countriesOf(view: WorldView): number {
  return Object.values(view.owners).filter(
    (owner) => owner.kind === 'player' && owner.id === view.you,
  ).length
}

/** The world this browser played last, when it is still going: "Je wereld", with "Verder spelen". */
function useWorldGoing(api: WorldApi): WorldView | null {
  const [going, setGoing] = useState<WorldView | null>(null)
  useEffect(() => {
    const id = getLastWorld()
    if (id === null) return
    let current = true
    void api.getWorld(id, getToken()).then((answer) => {
      if (!current) return
      if (answer.ok) {
        // A world of somebody else's, or one that is over, is no use to go on with.
        if (answer.value.you !== undefined && answer.value.endedAt === null) {
          setGoing(answer.value)
        }
      } else if (answer.error === 'no-world') {
        clearLastWorld()
      }
    })
    return () => {
      current = false
    }
  }, [api])
  return going
}

/**
 * What "Tegen een bot" shows when you choose Wereld (issue #156): the world that is going, if there
 * is one, and a new world to begin: the map (issue #181), your country, the field and your shape.
 * "Start de wereld" makes the world on the server and goes to its address.
 */
export function WorldSetup({ api = worldApi, load = loadWorldMap }: WorldSetupProps) {
  const t = useText()
  const going = useWorldGoing(api)
  // Europa first, every time: the choice isn't remembered.
  const [mapId, setMapId] = useState<MapId>('europe')
  const [easier, setEasier] = useState(false)
  const [country, setCountry] = useState<CountryCode | null>(null)
  const [field, setField] = useState<FieldSettings>(DEFAULT_WORLD_FIELD)
  const [shape, setShape] = useState<ShapeId>(() => getShape() ?? 'cross')
  const [choosing, setChoosing] = useState(false)
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)
  const pick = useRef<HTMLButtonElement>(null)

  const map = WORLD_MAPS[mapId]
  const summary = useMemo(() => {
    if (country === null) return t('world.setup.country.none')
    return t('world.setup.country.summary', {
      country: countryName(t, country),
      start: t(START_NAMES[startDifficulty(map, country)]),
    })
  }, [map, country, t])
  const loadChosen = useCallback(() => load(mapId), [load, mapId])

  // Another map keeps your country only when it is on that map too: Turkey and Cyprus are on both.
  const chooseMap = (next: MapId) => {
    setMapId(next)
    if (!WORLD_MAPS[next].some(({ code }) => code === country)) setCountry(null)
  }

  const start = async () => {
    if (country === null) {
      pick.current?.focus()
      return
    }
    setStarting(true)
    setFailed(false)
    const made = await api.createWorld(getToken(), {
      map: mapId,
      field,
      country,
      shape,
      ...(easier ? { easier: true as const } : {}),
    })
    if (!made.ok) {
      setStarting(false)
      setFailed(true)
      return
    }
    setLastWorld(made.value)
    navigate(worldPath(made.value))
  }

  const you = going?.players.find(({ id }) => id === going.you)

  return (
    <>
      {going && you && (
        <section className="choice choice-primary world-going" aria-labelledby="world-going-title">
          <h2 id="world-going-title">{t('world.setup.yours.title')}</h2>
          <p>
            {t('world.setup.yours.from', {
              map: t(`world.map.name.${going.map}`),
              country: countryName(t, you.country),
            })}
          </p>
          <p className="world-going-count">
            <span>
              {t('world.count', { have: countriesOf(going), all: WORLD_MAPS[going.map].length })}
            </span>
            <Hearts left={you.lives} />
          </p>
          <button
            type="button"
            className="rematch"
            onClick={() => {
              navigate(worldPath(going.id))
            }}
          >
            {t('world.setup.yours.continue')}
          </button>
        </section>
      )}

      <section className="world-new" aria-labelledby="world-new-title">
        <h2 id="world-new-title">{t('world.setup.new.title')}</h2>
        <MapPicker value={mapId} onChange={chooseMap} load={load} />
        <EasierChoice value={easier} onChange={setEasier} />
        <div className="world-country">
          <div>
            <p className="world-country-label">{t('world.setup.country')}</p>
            <p className="world-country-summary">{summary}</p>
          </div>
          <button
            type="button"
            ref={pick}
            className="button"
            onClick={() => {
              setChoosing(true)
            }}
          >
            {t('world.setup.country.pick')}
          </button>
        </div>
        <FieldPicker value={field} onChange={setField} allowed={isWorldField} />
        <ShapePicker label={t('room.pickShape')} value={shape} onChange={setShape} />
        <section className="world-how" aria-labelledby="world-how-title">
          <h3 id="world-how-title">{t('world.setup.how.title')}</h3>
          <p>{t('world.setup.how.body', { all: map.length })}</p>
        </section>
        {failed && (
          <p className="world-setup-failed" role="alert">
            {t('world.setup.failed')}
          </p>
        )}
        {starting && (
          <p className="world-setup-busy" role="status">
            {t('world.setup.starting')}
          </p>
        )}
        <button
          type="button"
          className="rematch"
          disabled={starting}
          onClick={() => {
            void start()
          }}
        >
          {t('world.setup.start')}
        </button>
      </section>

      {choosing && (
        <WorldScreen
          mode="choose"
          mapId={mapId}
          load={loadChosen}
          shape={shape}
          onChoose={(code) => {
            setCountry(code)
            setChoosing(false)
          }}
          onClose={() => {
            setChoosing(false)
          }}
        />
      )}
    </>
  )
}
