import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { CountryCode, World, WorldMap } from '../../shared/world/rules.ts'
import { DEFAULT_WORLD_FIELD } from '../../shared/world/rules.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { useMotion } from '../motion/preference.ts'
import { inertAround } from '../play/playMode.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { countryName } from './countryNames.ts'
import { Hearts } from './Hearts.tsx'
import type { MapGeometry } from './geometry.ts'
import { loadWorldMap } from './loadMap.ts'
import { ZOOM_STEP, fitBox, unionOf, wholeMap } from './mapView.ts'
import type { Box, Size } from './mapView.ts'
import { useMapView } from './useMapView.ts'
import { WorldCard } from './WorldCard.tsx'
import type { CardInfo } from './WorldCard.tsx'
import { WorldList } from './WorldList.tsx'
import type { ListRow } from './WorldList.tsx'
import { WorldMapView } from './WorldMapView.tsx'
import { WORLD_MAP } from './worldMap.ts'
import { mineBordering, sortCountries, stepTowards, viewChoice, viewWorld } from './view.ts'
import type { Taken } from './view.ts'
import '../online/Online.css'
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
  /** The rules' map of the countries; the 47 of the game unless a test has a smaller one. */
  map?: WorldMap
  /** Gives the drawn map; the real one is fetched when the screen opens. */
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
  /** The player attacks a country. */
  onAttack: (code: CountryCode) => void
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

type Loaded =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly geometry: MapGeometry }
  | { readonly status: 'failed' }

/** Loads the map, and again when it is asked to. */
function useGeometry(load: () => Promise<MapGeometry>): { loaded: Loaded; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; loaded: Loaded } | null>(null)
  useEffect(() => {
    let current = true
    load().then(
      (geometry) => {
        if (current) setResult({ attempt, loaded: { status: 'ready', geometry } })
      },
      () => {
        if (current) setResult({ attempt, loaded: { status: 'failed' } })
      },
    )
    return () => {
      current = false
    }
  }, [load, attempt])
  const loaded: Loaded = result?.attempt === attempt ? result.loaded : { status: 'loading' }
  const retry = useCallback(() => {
    setAttempt((was) => was + 1)
  }, [])
  return { loaded, retry }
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
  const map = props.map ?? WORLD_MAP
  const t = useText()
  const format = useFormat()
  const motion = useMotion()
  const { loaded, retry } = useGeometry(props.load ?? loadWorldMap)
  const geometry = loaded.status === 'ready' ? loaded.geometry : null

  const layer = useRef<HTMLElement>(null)
  const listButton = useRef<HTMLButtonElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const [chosen, setChosen] = useState<CountryCode | null>(null)
  const [listOpen, setListOpen] = useState(false)

  const world = mode === 'play' ? props.world : null
  const me = mode === 'play' ? props.me : ''
  const present = mode === 'play' ? props.present : undefined
  const taken = mode === 'choose' ? props.taken : undefined
  const model = useMemo(() => {
    if (mode === 'choose') return viewChoice(map, taken)
    if (!world) return null
    return viewWorld(world, map, me, present)
  }, [mode, map, taken, world, me, present])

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
      return home ? fitBox(home, surface, geometry.frame, 0.3) : wholeMap(geometry.frame)
    },
    [geometry, home],
  )
  const { view, size, opened, attachSurface, attachWrapper, onClickCapture, zoomBy, goTo } =
    useMapView(geometry?.frame ?? NO_FRAME, motion, geometry && model ? homeView : null)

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
  useEffect(() => {
    escape.current = () => {
      if (listOpen) setListOpen(false)
      else if (chosen) setChosen(null)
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
  const select = useCallback((code: CountryCode | null, how: 'pointer' | 'keyboard') => {
    flushSync(() => {
      setChosen(code)
    })
    if (code && how === 'keyboard') {
      const target = action.current ?? layer.current?.querySelector<HTMLElement>('.world-card')
      target?.focus({ preventScroll: true })
    }
  }, [])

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
      return holder.kind === 'player'
        ? { kind: 'taken', by: holder.name, neighbours }
        : { kind: 'start', neighbours }
    }
    if (holder.kind === 'me') return { kind: 'own' }
    if (state.open) {
      return { kind: 'attack', borders: mineBordering(map, model.mine, chosen) }
    }
    if (state.blocked === 'not-neighbour') {
      return { kind: 'far', first: stepTowards(map, open, chosen) }
    }
    return { kind: 'held', by: holder.kind === 'player' ? holder.name || null : null }
  }, [chosen, model, mode, map, open, levelOf, nameOf, format.locale])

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

  const mapName = useMemo(() => {
    if (mode === 'choose') return t('world.map.labelChoose')
    if (!model) return ''
    const names = (codes: readonly CountryCode[]) => format.list(codes.map(nameOf))
    return open.length > 0
      ? t('world.map.label', { have: names(mineByName), attack: names(open) })
      : t('world.map.labelNone', { have: names(mineByName) })
  }, [mode, model, open, mineByName, nameOf, format, t])

  const attack = (code: CountryCode) => {
    if (mode === 'play') props.onAttack(code)
  }
  const start = (code: CountryCode) => {
    if (mode === 'choose') props.onChoose(code)
  }

  const chosenState = chosen ? model?.states.get(chosen) : undefined
  const lives = world?.players.find(({ id }) => id === me)?.lives
  const needsRetry = failed || loaded.status === 'failed'
  const retryNow = () => {
    if (loaded.status === 'failed') retry()
    onRetry?.()
  }
  const unavailable = needsRetry || !model || !geometry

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
      <div className="world-main" inert={listOpen}>
        <div className="world-surface" ref={attachSurface} onClickCapture={onClickCapture}>
          {geometry && model && opened && !needsRetry && (
            <WorldMapView
              geometry={geometry}
              view={view}
              size={size}
              states={model.states}
              shape={mode === 'play' ? shape : null}
              home={world?.players.find(({ id }) => id === me)?.country ?? null}
              chosen={chosen}
              targets={open}
              name={mapName}
              onSelect={select}
              attachWrapper={attachWrapper}
            />
          )}
        </div>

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
              {mode === 'choose' ? t('world.choose.title') : t('world.title')}
            </h2>
            {mode === 'play' && model && (
              <p>{t('world.count', { have: model.mine.length, all: map.length })}</p>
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

        <div className="world-card-slot" aria-live="polite" aria-atomic="true">
          {chosen && card && chosenState && !needsRetry && (
            <WorldCard
              key={chosen}
              code={chosen}
              state={chosenState}
              info={card}
              field={field}
              actionRef={action}
              onClose={() => {
                setChosen(null)
              }}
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
          onClose={() => {
            setListOpen(false)
          }}
          onAttack={attack}
          onChoose={start}
        />
      )}
    </section>
  )
}
