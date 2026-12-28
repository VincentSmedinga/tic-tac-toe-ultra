import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import type { MapId } from '../../shared/world/maps.ts'
import type { CountryCode, World, WorldMap } from '../../shared/world/rules.ts'
import { adviseAttack } from '../../shared/world/advice.ts'
import { DEFAULT_WORLD_FIELD, helpersOf, isIn, playedMap } from '../../shared/world/rules.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { useMotion } from '../motion/preference.ts'
import { LEVEL_NAMES } from '../play/computer.ts'
import { inertAround } from '../play/playMode.ts'
import { useShapeNames } from '../shapes/names.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { countryName } from './countryNames.ts'
import { Hearts } from './Hearts.tsx'
import type { MapGeometry } from './geometry.ts'
import { loadWorldMap } from './loadMap.ts'
import { MAX_ZOOMS, ZOOM_STEP, clampView, fitBox, unionOf, wholeMap } from './mapView.ts'
import { edgeSpot, isOnScreen } from './adviceMark.ts'
import type { Box, Size } from './mapView.ts'
import { SquireRow } from './SquireRow.tsx'
import type { SquireSide } from './SquireRow.tsx'
import { SquireSheet } from './SquireSheet.tsx'
import { useGeometry } from './useGeometry.ts'
import { SquireCard } from './SquireCard.tsx'
import { botSquires, canName, mySquires, squiresIn } from './squires.ts'
import type { Naming } from './useNaming.ts'
import { useMapView } from './useMapView.ts'
import { useSquireChoice } from './useSquireChoice.ts'
import { WorldCard } from './WorldCard.tsx'
import type { CardInfo } from './WorldCard.tsx'
import { WorldList } from './WorldList.tsx'
import type { ListRow } from './WorldList.tsx'
import { WorldMapView } from './WorldMapView.tsx'
import { mineBordering, sortCountries, stepTowards, viewStart, viewWorld } from './view.ts'
import type { Taken } from './view.ts'
import '../online/Online.css'
import './Advice.css'
import './WorldScreen.css'

/** The frame used while the map is loading. */
const NO_FRAME: Box = { x: 0, y: 0, w: 1, h: 1 }

interface Common {
  /** Closes the screen: the world stays as it is. */
  onClose: () => void
  /** Asked again after the world or the map couldn't be loaded; the map is also tried again. */
  onRetry?: () => void
  /** The world can't be loaded. */
  failed?: boolean
  /**
   * Which map the world is played on: its countries, its drawing, its zoom and its name. Europe when
   * not given; null while the world isn't there yet, so nothing is loaded and the bar says "Wereld".
   */
  mapId?: MapId | null
  /** The rules' map of the countries; the map's own unless a test has a smaller one. */
  map?: WorldMap
  /** Gives the drawn map; the map's own is fetched when the screen opens. */
  load?: () => Promise<MapGeometry>
}

interface Playing extends Common {
  mode: 'play'
  /** The world; null while it is loading. */
  world: World | null
  /** Your id in it. */
  me: string
  /** The ids of the players who are there; everybody, when it is not given. */
  present?: ReadonlySet<string>
  /** The connection to a world played together is lost: the map stays, attacking waits. */
  lost?: boolean
  /** The player you attacked, who is deciding whether to defend: "Sanne beslist…". */
  waitingFor?: string | null
  /** Somebody attacks a country of yours and asks you to defend it. */
  challenge?: ChallengeInfo | null
  onDefend?: (challenge: string) => void
  /** What happened while you looked at the map, in words: "Sanne verovert België." */
  news?: readonly string[]
  /** The player attacks a country, with a squire or alone. */
  onAttack: (code: CountryCode, helper?: CountryCode) => void
  /** The player names one of their countries a squire; without it there is no button for it. */
  onName?: (code: CountryCode) => void
  /** How the namings asked for go, by country. */
  naming?: ReadonlyMap<CountryCode, Naming>
  /** The country whose attack the world refused because of the squire: its card says so. */
  refusedHelp?: CountryCode | null
  /** That refusal has been read: the card was put away or another country chosen. */
  onRefusalSeen?: () => void
}

interface Choosing extends Common {
  mode: 'choose'
  /** The shape you will play, in whose colour the map shows what is yours. */
  shape: ShapeId
  /** Countries somebody else has chosen, which can't be chosen. */
  taken?: readonly Taken[]
  /** The player begins in a country. */
  onChoose: (code: CountryCode) => void
}

export type WorldScreenProps = Playing | Choosing

/** An attack on a country of yours that waits for your answer. */
export interface ChallengeInfo {
  readonly id: string
  readonly country: CountryCode
  /** The id of the player who attacks. */
  readonly attacker: string
}

const STAY_SHAPE: ShapeId = 'cross'

/**
 * The world screen (issue #155): a full-screen layer with the map of the world, a bar with your
 * countries and lives, zoom buttons, a card for the chosen country and Lijst. The same screen
 * chooses the country you begin in. It takes a world (the state of the rules) and calls back when
 * somebody attacks, chooses or closes; it asks the server nothing. docs/architecture/world.md.
 */
export function WorldScreen(props: WorldScreenProps) {
  const { mode, onClose, onRetry, failed = false } = props
  const known = props.mapId !== null
  const mapId = props.mapId ?? 'europe'
  // The levels as they are played in this world: no Moeilijk in an easier one (`playedMap`).
  const drawnMap = props.map ?? WORLD_MAPS[mapId]
  const easier = props.mode === 'play' ? props.world?.easier : undefined
  const map = useMemo(
    () => playedMap(easier === true ? { easier } : {}, drawnMap),
    [easier, drawnMap],
  )
  const maxZoom = MAX_ZOOMS[mapId]
  const t = useText()
  const format = useFormat()
  const motion = useMotion()
  const loadOwn = useCallback(
    () => (known ? loadWorldMap(mapId) : new Promise<never>(() => undefined)),
    [known, mapId],
  )
  const { loaded, retry } = useGeometry(props.load ?? loadOwn)
  const geometry = loaded.status === 'ready' ? loaded.geometry : null

  const layer = useRef<HTMLElement>(null)
  const listButton = useRef<HTMLButtonElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const change = useRef<HTMLButtonElement>(null)
  const refusedHelp = props.mode === 'play' ? (props.refusedHelp ?? null) : null
  const [chosen, setChosen] = useState<CountryCode | null>(null)
  // A refused squire opens the card that says so, also after an attack from Lijst or a battle.
  const [shownRefusal, setShownRefusal] = useState<CountryCode | null>(null)
  if (refusedHelp !== shownRefusal) {
    setShownRefusal(refusedHelp)
    if (refusedHelp !== null) setChosen(refusedHelp)
  }
  const [listOpen, setListOpen] = useState(false)
  // Whether the sheet of "Wissel" was asked for.
  const [picking, setPicking] = useState(false)

  const world = mode === 'play' ? props.world : null
  const me = mode === 'play' ? props.me : ''
  const present = mode === 'play' ? props.present : undefined
  const taken = mode === 'choose' ? props.taken : undefined
  const lost = mode === 'play' && props.lost === true
  const waitingFor = mode === 'play' ? (props.waitingFor ?? null) : null
  const challenge = mode === 'play' ? (props.challenge ?? null) : null
  const news = mode === 'play' ? (props.news ?? []) : []
  // A world with more than one player is played together: it says who is there and who has what.
  const together = (world?.players.length ?? 0) > 1
  const shapes = useShapeNames()
  /** What a player of the world is called: "Jij", the name they typed, or their shape. */
  const playerName = useCallback(
    (id: string) => {
      if (id === me) return t('world.you')
      const player = world?.players.find((each) => each.id === id)
      if (!player) return ''
      return player.name === '' ? shapes.title(player.shape) : player.name
    },
    [world, me, t, shapes],
  )
  const squire = useSquireChoice(world, map, me, chosen)
  const model = useMemo(() => {
    if (mode === 'choose') return viewStart(map, taken)
    if (!world) return null
    return viewWorld(world, map, me, present)
  }, [mode, map, taken, world, me, present])

  // The advice: which country to attack next. Worked out here from the world the screen has, so it
  // moves with every battle and every move of others; nothing while the world isn't there, the
  // connection is lost, or there is nothing to advise (a world over, nothing to attack, choose mode).
  const advice = useMemo(() => {
    if (mode !== 'play' || !world || !model || lost || failed) return null
    const here = present ?? new Set(world.players.map(({ id }) => id))
    return adviseAttack(world, map, me, here)
  }, [mode, world, model, lost, failed, map, me, present])
  const advised = advice?.country ?? null
  // The line under the bar that says there is no good choice; a challenge has the screen's attention.
  const noGoodChoice = advice?.level === 'hard' && !challenge

  // Who is whose squire, and yours among them.
  const squires = useMemo(() => (world ? squiresIn(world) : undefined), [world])
  const own = useMemo(
    () => (squires ? mySquires(squires, me) : new Set<CountryCode>()),
    [squires, me],
  )

  // Where the screen opens: on your countries and what you can attack; the whole map when there is none.
  const home = useMemo(() => {
    if (!geometry || !model || mode === 'choose') return null
    const boxes = [...model.mine, ...model.open].flatMap((code) => {
      const land = geometry.land[code]
      return land ? [land.box] : []
    })
    return unionOf(boxes)
  }, [geometry, model, mode])
  const homeView = useCallback(
    (surface: Size) => {
      if (!geometry) return wholeMap(NO_FRAME)
      return home ? fitBox(home, surface, geometry.frame, 0.3, maxZoom) : wholeMap(geometry.frame)
    },
    [geometry, home, maxZoom],
  )
  const { view, size, opened, attachSurface, attachWrapper, onClickCapture, zoomBy, goTo } =
    useMapView(geometry?.frame ?? NO_FRAME, motion, geometry && model ? homeView : null, maxZoom)

  const shape: ShapeId =
    mode === 'choose'
      ? props.shape
      : (world?.players.find(({ id }) => id === me)?.shape ?? STAY_SHAPE)
  const field = world?.field ?? DEFAULT_WORLD_FIELD

  const nameOf = useCallback((code: CountryCode) => countryName(t, code), [t])
  const levelOf = useCallback(
    (code: CountryCode) => map.find((country) => country.code === code)?.level ?? 'easy',
    [map],
  )

  // The countries to go to with the tab key and to list: the open ones, easiest first.
  const open = useMemo(
    () => (model ? sortCountries(model.open, levelOf, nameOf, format.locale, mode === 'play') : []),
    [model, levelOf, nameOf, format.locale, mode],
  )

  // The layer: the page behind is inert and does not scroll, the focus is in the screen and goes
  // back to where it was, and Escape puts away the list, then the card, then the screen.
  const escape = useRef<() => void>(() => undefined)
  const putAway = () => {
    setChosen(null)
    if (mode === 'play') props.onRefusalSeen?.()
  }
  useEffect(() => {
    escape.current = () => {
      if (picking) setPicking(false)
      else if (listOpen) setListOpen(false)
      else if (chosen) putAway()
      else onClose()
    }
  })
  useEffect(() => {
    const element = layer.current
    const before = document.activeElement
    const restore = element ? inertAround(element) : () => undefined
    document.documentElement.setAttribute('data-world', '')
    element?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') escape.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      restore()
      document.documentElement.removeAttribute('data-world')
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])

  // After Lijst closes the focus goes back to its button.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !listOpen) listButton.current?.focus({ preventScroll: true })
    wasOpen.current = listOpen
  }, [listOpen])

  // A country chosen with the keyboard: the focus goes to its button, so that Enter attacks, or to
  // the card when it has none.
  const onRefusalSeen = mode === 'play' ? props.onRefusalSeen : undefined
  const select = useCallback(
    (code: CountryCode | null, how: 'pointer' | 'keyboard') => {
      flushSync(() => {
        setChosen(code)
      })
      if (code !== refusedHelp) onRefusalSeen?.()
      if (code && how === 'keyboard') {
        const target = action.current ?? layer.current?.querySelector<HTMLElement>('.world-card')
        target?.focus({ preventScroll: true })
      }
    },
    [refusedHelp, onRefusalSeen],
  )

  const card: CardInfo | null = useMemo(() => {
    if (!chosen || !model) return null
    const state = model.states.get(chosen)
    if (!state) return null
    const { holder } = state
    if (mode === 'choose') {
      const country = map.find(({ code }) => code === chosen)
      const neighbours = sortCountries(
        country ? [...country.land, ...country.sea] : [],
        levelOf,
        nameOf,
        format.locale,
        false,
      )
      // What the card says of the neighbours: how many there are and how many play as `easy`.
      const start = {
        difficulty: state.start ?? 'easy',
        neighbours,
        easy: neighbours.filter((code) => levelOf(code) === 'easy').length,
      }
      if (state.near) {
        return { kind: 'near', country: state.near.country, by: state.near.name, ...start }
      }
      return holder.kind === 'player'
        ? { kind: 'taken', by: holder.name, ...start }
        : { kind: 'start', ...start }
    }
    if (holder.kind === 'me') return { kind: 'own' }
    if (state.open) {
      return { kind: 'attack', borders: mineBordering(map, model.mine, chosen) }
    }
    if (state.blocked === 'not-neighbour') {
      return { kind: 'far', first: stepTowards(map, open, chosen) }
    }
    if (state.blocked === 'busy') {
      // The battle that is in the way: one for this country, or one its owner or you play.
      const owner = holder.kind === 'player' ? holder.id : null
      const of = (id: string | null) => (fight: World['fights'][number]) =>
        id !== null &&
        (fight.attacker === id || (fight.defender.kind === 'player' && fight.defender.id === id))
      const others = (world?.fights ?? []).filter((fight) => fight.attacker !== me)
      const fight =
        others.find((each) => each.country === chosen) ??
        others.find(of(owner)) ??
        others.find(of(me))
      if (fight) return { kind: 'busy', by: playerName(fight.attacker), against: fight.country }
    }
    if (state.blocked === 'locked' && holder.kind === 'player') {
      return { kind: 'locked', by: playerName(holder.id) }
    }
    return { kind: 'held', by: holder.kind === 'player' ? playerName(holder.id) || null : null }
  }, [chosen, model, mode, map, open, levelOf, nameOf, format.locale, world, me, playerName])

  // Who is there and whose countries are locked, in words; nothing until the world has said so.
  const presence = useMemo(() => {
    if (!together || !world || !present) return null
    const others = world.players.filter((player) => player.id !== me && isIn(world, player))
    const there = others.filter(({ id }) => present.has(id)).map(({ id }) => playerName(id))
    const away = others.filter(({ id }) => !present.has(id)).map(({ id }) => playerName(id))
    return [
      there.length > 0
        ? t('world.together.there', { names: format.list(there), count: there.length })
        : t('world.together.alone'),
      ...(away.length > 0 ? [t('world.together.locked', { names: format.list(away) })] : []),
    ].join(' ')
  }, [together, world, present, me, playerName, format, t])

  /** How many countries each player has, in the order of the world; yours first. */
  const counts = useMemo(() => {
    if (!together || !world) return []
    const have = (id: string) =>
      Object.values(world.owners).filter((owner) => owner.kind === 'player' && owner.id === id)
        .length
    const players = [...world.players].sort((a, b) => Number(b.id === me) - Number(a.id === me))
    return players.map(({ id, shape: of }) => ({ id, shape: of, count: have(id) }))
  }, [together, world, me])

  // The shapes on the map: every player's on the country they began in, for as long as it is theirs.
  const homes = useMemo(() => {
    if (mode === 'choose') {
      return (taken ?? []).map(({ country, shape: of }) => ({ code: country, shape: of }))
    }
    if (!world) return []
    return world.players
      .filter(({ id, country }) => {
        const owner = world.owners[country]
        return id === me || (owner?.kind === 'player' && owner.id === id)
      })
      .map(({ country, shape: of }) => ({ code: country, shape: of }))
  }, [mode, taken, world, me])

  // A challenge takes the focus: its button is the thing to do now.
  const defend = useRef<HTMLButtonElement>(null)
  const challengeId = challenge?.id
  useEffect(() => {
    if (challengeId !== undefined) defend.current?.focus({ preventScroll: true })
  }, [challengeId])

  const rows: ListRow[] = useMemo(() => {
    if (!model) return []
    const codes =
      mode === 'choose'
        ? sortCountries(
            map.map(({ code }) => code),
            levelOf,
            nameOf,
            format.locale,
            false,
          )
        : open
    return codes.flatMap((code) => {
      const state = model.states.get(code)
      if (!state) return []
      const by = state.holder.kind === 'player' && mode === 'choose' ? state.holder.name : undefined
      return [{ code, state, ...(by !== undefined ? { takenBy: by } : {}) }]
    })
  }, [model, mode, map, open, levelOf, nameOf, format.locale])

  const mineByName = useMemo(
    () => (model ? sortCountries(model.mine, levelOf, nameOf, format.locale, false) : []),
    [model, levelOf, nameOf, format.locale],
  )

  /** A leader as a sentence names it: a country, or a player. */
  const leaderName = useCallback(
    (code: CountryCode) => {
      const squire = squires?.get(code)
      if (!squire) return ''
      return squire.leader.kind === 'bot'
        ? nameOf(squire.leader.country)
        : playerName(squire.leader.id)
    },
    [squires, nameOf, playerName],
  )

  /** What a row of Lijst says about squires. */
  const squireNote = useCallback(
    (code: CountryCode) => {
      if (!world || !squires) return null
      if (own.has(code)) return t('world.squire.rowYours')
      const has = botSquires(world, squires, code)
      const notes = [
        ...(squires.has(code) ? [t('world.squire.rowOf', { leader: leaderName(code) })] : []),
        ...(has.length > 0
          ? [t('world.squire.rowHas', { names: format.list(has.map(nameOf)), count: has.length })]
          : []),
      ]
      return notes.length > 0 ? notes.join(' · ') : null
    },
    [world, squires, own, leaderName, nameOf, format, t],
  )

  // Lijst's own section for the squires of others that it has no row for.
  const otherSquires = useMemo(() => {
    if (mode !== 'play' || !squires) return []
    const listed = new Set(rows.map(({ code }) => code))
    const codes = [...squires.keys()].filter((code) => !own.has(code) && !listed.has(code))
    return sortCountries(codes, levelOf, nameOf, format.locale, false)
  }, [mode, squires, rows, own, levelOf, nameOf, format.locale])

  // The map's name ("Azië") in the bar, and which map it is ("De kaart van Azië.") in its label.
  const mapTitle = known ? t(`world.map.name.${mapId}`) : t('world.title')
  const mapName = useMemo(() => {
    const which = t(`world.map.which.${mapId}`)
    if (mode === 'choose') return t('world.map.labelChoose', { map: which })
    if (!model) return ''
    const names = (codes: readonly CountryCode[]) => format.list(codes.map(nameOf))
    const label =
      open.length > 0
        ? t('world.map.label', { map: which, have: names(mineByName), attack: names(open) })
        : t('world.map.labelNone', { map: which, have: names(mineByName) })
    return own.size > 0 ? `${label} ${t('world.squire.mapLabel', { count: own.size })}` : label
  }, [mapId, mode, model, open, mineByName, own, nameOf, format, t])

  const attack = (code: CountryCode) => {
    // Attacking waits while there is no connection or an attack of yours waits for an answer.
    if (mode !== 'play' || lost || waitingFor !== null) return
    // The map shows what comes of it: who decides, or the question to defend.
    setListOpen(false)
    const helper = squire.helperFor(code)
    if (helper === null) props.onAttack(code)
    else props.onAttack(code, helper)
  }
  const start = (code: CountryCode) => {
    if (mode === 'choose') props.onChoose(code)
  }

  const chosenState = chosen ? model?.states.get(chosen) : undefined
  const lives = world?.players.find(({ id }) => id === me)?.lives
  const needsRetry = failed || loaded.status === 'failed'

  // Who plays in the attack of the card: your side, and the helper of the defender.
  let side: SquireSide | null = null
  let defence: { helper: CountryCode; leader: CountryCode } | undefined
  if (world && chosen && card?.kind === 'attack' && chosenState) {
    const { holder } = chosenState
    const helper = squire.helperFor(chosen)
    if (holder.kind === 'player') side = { kind: 'duel' }
    else if (squire.squires.length === 0) side = { kind: 'none' }
    else {
      side = {
        kind: 'choice',
        helper: helper === null ? null : { country: helper, level: levelOf(helper) },
      }
    }
    const theirs = helpersOf(world, map, chosen).defender
    // A bot country with one squire has it named on its card already: not said twice.
    const named = squires !== undefined && botSquires(world, squires, chosen).length === 1
    if (holder.kind === 'bot' && theirs !== null && !named) {
      defence = { helper: theirs, leader: holder.country }
    }
  }
  const sheetOpen = picking && !challenge && side?.kind === 'choice' && !needsRetry
  if (picking && !sheetOpen) setPicking(false)

  // The advised country when it is off the map's picture: where the button on the edge goes.
  const advisedLand = advised && geometry ? geometry.land[advised] : undefined
  const advisedAway =
    advised &&
    advisedLand &&
    geometry &&
    opened &&
    !needsRetry &&
    !isOnScreen(advisedLand.box, view, size, geometry.frame)
      ? {
          code: advised,
          at: advisedLand.label,
          ...edgeSpot(advisedLand.label, view, size, geometry.frame, chosen !== null),
        }
      : null

  const retryNow = () => {
    if (loaded.status === 'failed') retry()
    onRetry?.()
  }
  const unavailable = needsRetry || !model || !geometry

  // After the sheet of "Wissel" closes the focus goes back to it, or to the button of the card.
  const wasPicking = useRef(false)
  useEffect(() => {
    if (wasPicking.current && !sheetOpen) {
      ;(change.current ?? action.current)?.focus({ preventScroll: true })
    }
    wasPicking.current = sheetOpen
  }, [sheetOpen])

  return (
    <section
      className="world"
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-title"
      ref={layer}
      tabIndex={-1}
      data-mode={mode}
      style={{ ['--own' as string]: `var(--shape-${shape})` }}
    >
      <div className="world-main" inert={listOpen || sheetOpen}>
        <div className="world-surface" ref={attachSurface} onClickCapture={onClickCapture}>
          {geometry && model && opened && !needsRetry && (
            <WorldMapView
              geometry={geometry}
              view={view}
              size={size}
              states={model.states}
              homes={homes}
              chosen={chosen}
              squires={squires}
              advised={advised}
              targets={open}
              name={mapName}
              onSelect={select}
              attachWrapper={attachWrapper}
            />
          )}
        </div>

        <div className="world-top">
          <header className="world-bar">
            <button
              type="button"
              className="world-icon-button"
              aria-label={t('world.close')}
              onClick={onClose}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6L6 18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <div className="world-heading">
              <h2 id="world-title">
                {mode === 'choose' && t('world.choose.title')}
                {mode === 'play' &&
                  (together
                    ? t('world.together.title', { count: world?.players.length ?? 0 })
                    : mapTitle)}
              </h2>
              {mode === 'choose' && (
                <p>{t('world.choose.count', { map: mapTitle, all: map.length })}</p>
              )}
              {mode === 'play' && model && !together && (
                <p>{t('world.count', { have: model.mine.length, all: map.length })}</p>
              )}
              {together && (
                <ul className="world-counts" aria-label={t('world.together.players')}>
                  {counts.map(({ id, shape: of, count }) => (
                    <li
                      key={id}
                      aria-label={t('world.together.countries', { name: playerName(id), count })}
                      style={{ ['--fill' as string]: `var(--shape-${of})` }}
                    >
                      <ShapeIcon shape={of} size={18} decorative />
                      <span aria-hidden="true">
                        {id === me ? `${playerName(id)} ${String(count)}` : String(count)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {lives !== undefined && <Hearts left={lives} />}
            <button
              type="button"
              ref={listButton}
              className="button world-list-button"
              aria-haspopup="dialog"
              disabled={unavailable}
              onClick={() => {
                setListOpen(true)
              }}
            >
              {t('world.list.open')}
            </button>
          </header>

          <div className="world-under">
            {(presence !== null ||
              lost ||
              waitingFor !== null ||
              news.length > 0 ||
              noGoodChoice) && (
              <div className="world-strip">
                {lost ? (
                  <p role="status">{t('world.lost')}</p>
                ) : (
                  presence !== null && <p role="status">{presence}</p>
                )}
                {waitingFor !== null && !lost && (
                  <p role="status">{t('world.waiting', { name: waitingFor })}</p>
                )}
                {news.length > 0 && (
                  <p role="status" className="world-news">
                    {news.join(' ')}
                  </p>
                )}
                {noGoodChoice && (
                  <p role="status" className="world-advice-none">
                    {t('world.advice.hard')}
                  </p>
                )}
              </div>
            )}

            <div className="world-zoom">
              <button
                type="button"
                className="world-icon-button"
                aria-label={t('world.zoom.in')}
                disabled={unavailable}
                onClick={() => {
                  zoomBy(ZOOM_STEP)
                }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path
                    d="M12 5v14M5 12h14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="world-icon-button"
                aria-label={t('world.zoom.out')}
                disabled={unavailable}
                onClick={() => {
                  zoomBy(1 / ZOOM_STEP)
                }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path
                    d="M5 12h14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              {mode === 'play' && (
                <button
                  type="button"
                  className="world-icon-button"
                  aria-label={t('world.zoom.mine')}
                  disabled={unavailable}
                  onClick={() => {
                    goTo(homeView(size))
                  }}
                >
                  <ShapeIcon shape={shape} size={26} decorative />
                </button>
              )}
            </div>
          </div>
        </div>

        {advisedAway && (
          <button
            type="button"
            className="world-advice-go"
            style={{ left: `${advisedAway.x}px`, top: `${advisedAway.y}px` }}
            aria-label={t('world.advice.goName', { country: nameOf(advisedAway.code) })}
            onClick={(event) => {
              // The map moves to the country and its card opens, as choosing it does; nothing is attacked.
              goTo({
                ...clampView(
                  { cx: advisedAway.at.x, cy: advisedAway.at.y, zoom: view.zoom },
                  size,
                  geometry?.frame ?? NO_FRAME,
                  maxZoom,
                ),
              })
              select(advisedAway.code, event.detail === 0 ? 'keyboard' : 'pointer')
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              aria-hidden="true"
              style={{ transform: `rotate(${String(advisedAway.angle)}deg)` }}
            >
              <path
                d="M4 12h15M13 6l6 6-6 6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span aria-hidden="true">
              {t('world.advice.go', { country: nameOf(advisedAway.code) })}
            </span>
          </button>
        )}

        <div className="world-card-slot" aria-live="polite" aria-atomic="true">
          {challenge && world && (
            <section
              className="world-card world-challenge"
              role="alertdialog"
              aria-labelledby="world-challenge-title"
              aria-describedby="world-challenge-text"
            >
              <h3 className="world-card-name" id="world-challenge-title">
                <ShapeIcon
                  shape={
                    world.players.find(({ id }) => id === challenge.attacker)?.shape ?? STAY_SHAPE
                  }
                  size={26}
                  decorative
                />
                {t('world.challenge.title', {
                  name: playerName(challenge.attacker),
                  country: nameOf(challenge.country),
                })}
              </h3>
              <p id="world-challenge-text">
                {t('world.challenge.body', {
                  level: t(LEVEL_NAMES[levelOf(challenge.country)]),
                })}
              </p>
              <button
                type="button"
                ref={defend}
                className="button button-primary world-card-action"
                onClick={() => {
                  if (mode === 'play') props.onDefend?.(challenge.id)
                }}
              >
                {t('world.challenge.defend', { country: nameOf(challenge.country) })}
              </button>
            </section>
          )}
          {!challenge && chosen && card && chosenState && !needsRetry && (
            <WorldCard
              key={chosen}
              code={chosen}
              state={chosenState}
              info={card}
              field={field}
              actionRef={action}
              owner={
                together && chosenState.holder.kind === 'player'
                  ? playerName(chosenState.holder.id)
                  : undefined
              }
              waiting={lost || waitingFor !== null}
              advice={
                advice?.country === chosen
                  ? { level: advice.level, count: advice.count }
                  : undefined
              }
              row={
                side && (
                  <SquireRow
                    side={side}
                    defence={defence}
                    refused={refusedHelp === chosen}
                    changeRef={change}
                    onChange={() => {
                      setPicking(true)
                    }}
                  />
                )
              }
              squire={
                mode === 'play' &&
                world &&
                squires && (
                  <SquireCard
                    code={chosen}
                    of={
                      own.has(chosen)
                        ? { kind: 'mine' }
                        : squires.has(chosen)
                          ? { kind: 'theirs', leader: leaderName(chosen) }
                          : undefined
                    }
                    has={botSquires(world, squires, chosen)}
                    canName={canName(world, me, chosen)}
                    naming={props.naming?.get(chosen)}
                    onName={props.onName}
                  />
                )
              }
              onClose={putAway}
              onAttack={attack}
              onStart={start}
            />
          )}
        </div>

        {loaded.status === 'loading' && !needsRetry && (
          <p className="world-status" role="status">
            {t('world.loading')}
          </p>
        )}
        {geometry && !model && !needsRetry && (
          <p className="world-status" role="status">
            {t('world.loading')}
          </p>
        )}
        {needsRetry && (
          <div className="world-status world-failed" role="alert">
            <p>{t('world.failed')}</p>
            <button type="button" className="button button-primary" onClick={retryNow}>
              {t('world.retry')}
            </button>
          </div>
        )}
      </div>

      {listOpen && model && (
        <WorldList
          mode={mode}
          rows={rows}
          mine={mineByName}
          squireNote={squires && squires.size > 0 ? squireNote : undefined}
          easier={easier === true}
          others={otherSquires}
          squires={
            mode === 'play' && world && props.onName
              ? {
                  canName: (code) => canName(world, me, code),
                  naming: props.naming,
                  onName: props.onName,
                }
              : undefined
          }
          onClose={() => {
            setListOpen(false)
          }}
          onAttack={attack}
          onChoose={start}
        />
      )}
      {sheetOpen && world && chosen && model && (
        <SquireSheet
          country={chosen}
          squires={squire.squires}
          current={squire.helperFor(chosen)}
          others={mineByName.filter((code) => canName(world, me, code))}
          levelOf={levelOf}
          onChoose={(helper) => {
            squire.choose(chosen, helper)
            setPicking(false)
          }}
          onClose={() => {
            setPicking(false)
          }}
          naming={mode === 'play' ? props.naming : undefined}
          onName={mode === 'play' ? props.onName : undefined}
        />
      )}
    </section>
  )
}
