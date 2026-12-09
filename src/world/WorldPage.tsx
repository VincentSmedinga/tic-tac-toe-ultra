import { useCallback, useEffect, useMemo, useState } from 'react'
import { botPause } from '../../shared/bots.ts'
import type { Attack, WorldView } from '../../shared/world-protocol.ts'
import { useText } from '../i18n/store.ts'
import { getToken, setLastWorld } from '../online/identity.ts'
import { canGoBack, navigate } from '../online/route.ts'
import { thinkOffThread } from '../play/think.ts'
import type { Bots } from '../play/computer.ts'
import { worldApi } from './api.ts'
import type { WorldApi, WorldFailure } from './api.ts'
import { Battle } from './Battle.tsx'
import { worldOf } from './model.ts'
import { WorldEnd } from './WorldEnd.tsx'
import { WorldScreen } from './WorldScreen.tsx'
import type { MapGeometry } from './geometry.ts'
import './Battle.css'

type Loaded =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly view: WorldView }
  | { readonly status: 'missing' }
  | { readonly status: 'failed' }

type Stage =
  | { readonly kind: 'map' }
  /** An attack has been asked for and the world hasn't answered yet. */
  | { readonly kind: 'asking' }
  | { readonly kind: 'battle'; readonly attack: Attack }
  | { readonly kind: 'refused'; readonly error: WorldFailure }

interface WorldPageProps {
  id: string
  api?: WorldApi
  /** Where the bots think and how long they wait, and the map to draw: others in a test or a story. */
  think?: Bots['think']
  pause?: Bots['pause']
  load?: () => Promise<MapGeometry>
}

/** ✕: back to where you came from, or to Spellen when this address was opened directly. */
function leave(): void {
  if (canGoBack()) window.history.back()
  else navigate('/spellen')
}

/**
 * A world at `/wereld/<id>` (issue #156): the map of the world, the battles you play on it and its
 * end. It asks the server for the world and for each attack, and hands in the moves of a battle;
 * it plays no rule of its own. docs/architecture/world.md, The world at its address.
 */
export function WorldPage({
  id,
  api = worldApi,
  think = thinkOffThread,
  pause = botPause,
  load,
}: WorldPageProps) {
  const t = useText()
  const token = useMemo(() => getToken(), [])
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; loaded: Loaded } | null>(null)
  const [stage, setStage] = useState<Stage>({ kind: 'map' })
  // A world that has ended opens on how it ended; the map is a click away.
  const [looking, setLooking] = useState(false)

  useEffect(() => {
    let current = true
    void api.getWorld(id, token).then((answer) => {
      if (!current) return
      let loaded: Loaded
      if (answer.ok) loaded = { status: 'ready', view: answer.value }
      else loaded = { status: answer.error === 'no-world' ? 'missing' : 'failed' }
      setResult({ attempt, loaded })
    })
    return () => {
      current = false
    }
  }, [api, id, token, attempt])
  const loaded: Loaded = result?.attempt === attempt ? result.loaded : { status: 'loading' }
  const view = loaded.status === 'ready' ? loaded.view : null
  const endedAt = view?.endedAt ?? null
  const reload = useCallback(() => {
    setAttempt((was) => was + 1)
  }, [])

  // The world of this browser is the one "Tegen een bot" offers to go on with.
  const mine = view?.you !== undefined
  useEffect(() => {
    if (mine) setLastWorld(id)
  }, [mine, id])

  const answered = (world: WorldView) => {
    setResult({ attempt, loaded: { status: 'ready', view: world } })
  }

  const attack = (country: string) => {
    // A second tap while the world is still answering asks for nothing more.
    if (stage.kind === 'asking') return
    setStage({ kind: 'asking' })
    void api.attack(id, token, country).then((answer) => {
      if (answer.ok) {
        setStage({ kind: 'battle', attack: answer.value })
        return
      }
      setStage({ kind: 'refused', error: answer.error })
      // What the world says now may differ from what the map showed.
      if (answer.error !== 'network') reload()
    })
  }

  if (loaded.status === 'missing') {
    return (
      <section className="world-end-page" aria-label={t('world.title')}>
        <div className="world-result" role="alert">
          <h2>{t('world.missing')}</h2>
          <div className="game-actions">
            <button
              type="button"
              className="rematch"
              onClick={() => {
                navigate('/spellen')
              }}
            >
              {t('world.end.toGames')}
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (stage.kind === 'battle' && view) {
    return (
      <Battle
        view={view}
        attack={stage.attack}
        token={token}
        api={api}
        think={think}
        pause={pause}
        onAnswer={answered}
        onBack={() => {
          setStage({ kind: 'map' })
          // The world ended with this battle: the map is for looking at, after how it ended.
          if (endedAt !== null) setLooking(true)
        }}
        onAgain={attack}
        onStale={reload}
      />
    )
  }

  if (stage.kind === 'refused') {
    return (
      <section className="world-end-page" aria-label={t('world.title')}>
        <div className="world-result" role="alert">
          <p>{t(stage.error === 'network' ? 'world.error.network' : 'world.error.refused')}</p>
          <div className="game-actions">
            <button
              type="button"
              className="rematch"
              onClick={() => {
                setStage({ kind: 'map' })
              }}
            >
              {t('world.result.toMap')}
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (view && endedAt !== null && !looking) {
    return (
      <section className="world-end-page" aria-label={t('world.title')}>
        <WorldEnd
          view={view}
          onLook={() => {
            setLooking(true)
          }}
        />
      </section>
    )
  }

  return (
    <WorldScreen
      mode="play"
      world={view ? worldOf(view) : null}
      me={view?.you ?? ''}
      failed={loaded.status === 'failed'}
      onRetry={reload}
      onAttack={attack}
      onClose={leave}
      {...(load ? { load } : {})}
    />
  )
}
