import { useCallback, useMemo, useRef, useState } from 'react'
import { DEFAULT_MAP } from '../../shared/protocol.ts'
import type { ClientMessage, ErrorCode, StateMessage } from '../../shared/protocol.ts'
import { seatId } from '../../shared/room.ts'
import type { ShapeId } from '../../shared/shapes.ts'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import type { CountryCode, WorldMap } from '../../shared/world/rules.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { fieldLabel } from '../play/field.ts'
import { ShapePicker } from '../play/ShapePicker.tsx'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { countryName } from '../world/countryNames.ts'
import type { MapGeometry } from '../world/geometry.ts'
import { loadWorldMap } from '../world/loadMap.ts'
import type { LoadMap } from '../world/loadMap.ts'
import { fitBox, unionOf, wholeMap } from '../world/mapView.ts'
import { useGeometry } from '../world/useGeometry.ts'
import type { Taken } from '../world/view.ts'
import { viewChoice } from '../world/view.ts'
import { WorldMapView } from '../world/WorldMapView.tsx'
import { WorldScreen } from '../world/WorldScreen.tsx'
import { CopyLink } from './CopyLink.tsx'
import { roomPath } from './route.ts'
import { useScrollToTop } from './scroll.ts'
import '../world/WorldScreen.css'

interface WorldLobbyProps {
  state: StateMessage
  send: (message: ClientMessage) => void
  refused: ErrorCode | null
  /** Gives the drawn maps; the real ones are fetched. Another one in a test or a story. */
  load?: LoadMap
}

const nothing = () => undefined

/** The width the small map is drawn for; it scales with the card it is in. */
const MAP_WIDTH = 384
const MAP_HEIGHT = 288

/** The countries that are chosen, on a small map: a picture, with the choices in words. */
function ChosenMap({
  map,
  chosen,
  label,
  load,
}: {
  map: WorldMap
  chosen: readonly Taken[]
  label: string
  load: () => Promise<MapGeometry>
}) {
  const { loaded } = useGeometry(load)
  const states = useMemo(() => viewChoice(map, chosen, false).states, [map, chosen])
  if (loaded.status !== 'ready') return <div className="lobby-map" role="img" aria-label={label} />
  const { geometry } = loaded
  const size = { width: MAP_WIDTH, height: MAP_HEIGHT }
  // Around the countries that are chosen, with room to see where they are; the whole map before.
  const around = unionOf(
    chosen.flatMap(({ country }) => {
      const land = geometry.land[country]
      return land ? [land.box] : []
    }),
  )
  const view = around ? fitBox(around, size, geometry.frame, 1.5) : wholeMap(geometry.frame)
  return (
    <div className="lobby-map">
      <WorldMapView
        geometry={geometry}
        view={view}
        size={size}
        states={states}
        homes={chosen.map(({ country, shape }) => ({ code: country, shape }))}
        chosen={null}
        targets={[]}
        name={label}
        onSelect={nothing}
        attachWrapper={nothing}
      />
    </div>
  )
}

/**
 * The room of a world before it starts (issue #159): everybody chooses a shape and, on the map of
 * the room's world (#182), the country they begin in. A country somebody has can't be chosen again. The one who made the
 * room starts the world once everybody has both; the room then makes it and RoomPage goes there.
 */
export function WorldLobby({ state, send, refused, load = loadWorldMap }: WorldLobbyProps) {
  const t = useText()
  useScrollToTop('lobby')
  const { list } = useFormat()
  const shapes = useShapeNames()
  const [choosing, setChoosing] = useState(false)
  const pick = useRef<HTMLButtonElement>(null)

  const countries = state.lobby?.countries ?? {}
  // The map whoever made the room chose; a room from before maps is on Europe.
  const mapId = state.lobby?.map ?? DEFAULT_MAP
  const loadChosen = useCallback(() => load(mapId), [load, mapId])
  const mine = state.players.find((player) => player.id === state.you)
  const host = state.players[0]
  const isHost = host?.id === state.you
  const free = state.seats - state.players.length
  const myCountry: CountryCode | undefined = countries[state.you]

  /** What a player is called here: "Jij", the name they typed, their shape, or "Nieuwe speler". */
  const nameOf = (player: StateMessage['players'][number]) => {
    if (player.id === state.you) return t('world.you')
    if (player.name !== undefined) return player.name
    return player.shape ? shapes.title(player.shape) : t('player.anonymous')
  }

  const chosen: Taken[] = state.players.flatMap((player) => {
    const country = countries[player.id]
    return country !== undefined && player.shape
      ? [{ country, shape: player.shape, name: nameOf(player) }]
      : []
  })
  const others = chosen.filter(({ country }) => country !== myCountry)

  // Nothing to choose: every country is somebody's or borders somebody's (issue #258). Whoever has
  // a country can still keep it, so this is for a seat that has none.
  const noneLeft =
    myCountry === undefined &&
    viewChoice(WORLD_MAPS[mapId], others).open.length === 0 &&
    state.lobby?.world === undefined

  const takenShapes: Partial<Record<ShapeId, string>> = {}
  for (const player of state.players) {
    if (player.id !== state.you && player.shape) {
      takenShapes[player.shape] = player.name ?? t('player.someone')
    }
  }

  const noShape = state.players.filter((player) => player.shape === undefined)
  const noCountry = state.players.filter((player) => countries[player.id] === undefined)
  const ready = state.players.length >= 2 && noShape.length === 0 && noCountry.length === 0

  let status: string
  if (state.lobby?.world !== undefined) status = t('room.world.going')
  else if (state.players.length < 2) {
    status = t(state.seats > 2 ? 'room.status.waitMore' : 'room.status.waitSecond')
  } else if (mine?.shape === undefined) status = t('room.status.pickShape')
  else if (myCountry === undefined) status = t('room.world.status.pickCountry')
  else if (noShape.length > 0) {
    status = t('room.status.choosing', {
      names: list(noShape.map((player) => player.name ?? t('player.somePlayer'))),
      count: noShape.length,
    })
  } else if (noCountry.length > 0) {
    status = t('room.world.status.choosing', {
      names: list(noCountry.map(nameOf)),
      count: noCountry.length,
    })
  } else if (isHost) {
    status =
      free > 0 ? t('room.world.status.startNow', { count: free }) : t('room.world.status.ready')
  } else {
    status =
      host?.name === undefined
        ? t('room.world.status.waitFirst')
        : t('room.world.status.waitHost', { name: host.name })
  }

  const which = t(`world.map.which.${mapId}`)
  const mapLabel =
    chosen.length === 0
      ? t('room.world.map.none', { map: which })
      : t('room.world.map.chosen', {
          map: which,
          chosen: list(
            chosen.map(({ country, name }) =>
              t('room.world.map.entry', { country: countryName(t, country), name }),
            ),
          ),
        })

  return (
    <>
      <h2>{t('room.title')}</h2>
      <p
        className="room-code"
        aria-label={t('room.code', { letters: state.code.split('').join(' ') })}
      >
        {state.code}
      </p>
      <p className="field-label">
        {t('room.world.field', {
          map: t(`world.map.name.${mapId}`),
          field: fieldLabel(t, state.field),
          seats: state.seats,
        })}
      </p>
      {free > 0 && state.lobby?.world === undefined && (
        <CopyLink
          link={`${window.location.origin}${roomPath(state.code)}`}
          lead={t(state.seats > 2 ? 'room.share.others' : 'room.share.opponent')}
        />
      )}

      <ChosenMap map={WORLD_MAPS[mapId]} chosen={chosen} label={mapLabel} load={loadChosen} />

      <ul className="players lobby-countries">
        {Array.from({ length: state.seats }, (_, index) => {
          const id = seatId(index)
          const player = state.players.find((candidate) => candidate.id === id)
          if (player === undefined) {
            return (
              <li key={id} className="player player-free">
                <span className="shape-blank" aria-hidden="true" />
                <span className="player-text">{t('room.freeSeat', { number: index + 1 })}</span>
              </li>
            )
          }
          const country = countries[id]
          return (
            <li key={id} className="player" data-you={id === state.you || undefined}>
              {player.shape ? (
                <ShapeIcon shape={player.shape} size={32} decorative />
              ) : (
                <span className="shape-blank" aria-hidden="true" />
              )}
              <span className="player-text">{nameOf(player)}</span>
              <span className="lobby-country" data-none={country === undefined || undefined}>
                {country === undefined ? t('room.world.choosing') : countryName(t, country)}
              </span>
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        ref={pick}
        className="button"
        disabled={state.lobby?.world !== undefined}
        onClick={() => {
          setChoosing(true)
        }}
      >
        {t('world.setup.country.pick')}
      </button>
      <p className="field-tip">{t('room.world.tip')}</p>
      {noneLeft && (
        <p className="message" role="status">
          {t('room.world.noCountry')}
        </p>
      )}

      {refused !== null && REFUSED[refused] !== undefined && (
        <p className="message" role="alert">
          {t(REFUSED[refused])}
        </p>
      )}

      <ShapePicker
        label={t('room.pickShape')}
        value={mine?.shape ?? null}
        taken={takenShapes}
        onChange={(shape) => {
          send({ type: 'choose', shape })
        }}
      />

      <p role="status" id="world-lobby-status">
        {status}
      </p>
      {isHost && state.lobby?.world === undefined && (
        <button
          type="button"
          className="button button-primary"
          aria-disabled={!ready || undefined}
          aria-describedby="world-lobby-status"
          onClick={() => {
            if (ready) send({ type: 'start' })
          }}
        >
          {t('world.setup.start')}
        </button>
      )}

      {choosing && (
        <WorldScreen
          mode="choose"
          mapId={mapId}
          shape={mine?.shape ?? 'cross'}
          taken={others}
          load={loadChosen}
          onChoose={(country) => {
            send({ type: 'choose-country', country })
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

/** What the room refuses in this lobby, in words. */
const REFUSED: Partial<
  Record<
    ErrorCode,
    'problem.countryTaken' | 'problem.countryNear' | 'problem.countryNeeded' | 'world.setup.failed'
  >
> = {
  'country-taken': 'problem.countryTaken',
  'country-near': 'problem.countryNear',
  'country-needed': 'problem.countryNeeded',
  'world-failed': 'world.setup.failed',
}
