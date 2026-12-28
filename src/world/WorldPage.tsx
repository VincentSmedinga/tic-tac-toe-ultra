import { useCallback, useEffect, useMemo, useState } from 'react'
import { botPause } from '../../shared/bots.ts'
import type { Attack, WorldView } from '../../shared/world-protocol.ts'
import { isIn, playedMap } from '../../shared/world/rules.ts'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { getToken, setLastWorld } from '../online/identity.ts'
import { canGoBack, navigate } from '../online/route.ts'
import { thinkOffThread } from '../play/think.ts'
import type { Bots } from '../play/computer.ts'
import type { RoomDeps } from '../online/useRoom.ts'
import { useShapeNames } from '../shapes/names.ts'
import { countryName } from './countryNames.ts'
import { Duel } from './Duel.tsx'
import type { DuelInfo } from './Duel.tsx'
import { wonSquire } from './squires.ts'
import { useNaming } from './useNaming.ts'
import { useWorldSocket } from './useWorldSocket.ts'
import type { CreateWorldSocket } from './useWorldSocket.ts'
import { worldApi } from './api.ts'
import type { WorldApi, WorldFailure } from './api.ts'
import { Battle } from './Battle.tsx'
import { worldOf } from './model.ts'
import { defaultHelper } from './squireChoice.ts'
import { WorldEnd } from './WorldEnd.tsx'
import { WorldScreen } from './WorldScreen.tsx'
import { loadWorldMap } from './loadMap.ts'
import type { LoadMap } from './loadMap.ts'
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
  /** A battle against another player, in its room. */
  | { readonly kind: 'duel'; readonly duel: DuelInfo }
  | { readonly kind: 'refused'; readonly error: WorldFailure }

interface WorldPageProps {
  id: string
  api?: WorldApi
  /** Where the bots think and how long they wait, and the maps to draw: others in a test or a story. */
  think?: Bots['think']
  pause?: Bots['pause']
  load?: LoadMap
  /** The socket of a world played together, and the room of a battle in it. */
  createSocket?: CreateWorldSocket
  roomDeps?: RoomDeps
}

/**
 * What a battle that was played while you looked at the map means for you, in words: a country of
 * yours that a bot defended for you, which is conquered or kept.
 */
function newsOf(t: Text, view: WorldView, from: number, nameOf: (id: string) => string): string[] {
  return view.battles.slice(from).flatMap(({ attacker, defender, country, result }) => {
    if (defender.kind !== 'player' || defender.id !== view.you) return []
    const land = countryName(t, country)
    if (result === 'attacker') {
      return [t('world.result.conquered', { name: nameOf(attacker), country: land })]
    }
    return result === 'defender' ? [t('world.result.held', { country: land })] : []
  })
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
  load = loadWorldMap,
  createSocket,
  roomDeps,
}: WorldPageProps) {
  const t = useText()
  const shapes = useShapeNames()
  const token = useMemo(() => getToken(), [])
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; loaded: Loaded } | null>(null)
  const [stage, setStage] = useState<Stage>({ kind: 'map' })
  // The country whose attack was refused because of the squire that would go along.
  const [refusedHelp, setRefusedHelp] = useState<string | null>(null)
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
  // While the world is loaded again the map that is there stays, so it doesn't flash.
  const loaded: Loaded =
    result?.attempt === attempt || result?.loaded.status === 'ready'
      ? result.loaded
      : { status: 'loading' }
  const fetched = loaded.status === 'ready' ? loaded.view : null

  // A world with more than one player is played together: its socket says who is there, what is
  // asked of you and where your battles are, and the world itself on every change.
  const together = (fetched?.players.length ?? 0) > 1
  const socket = useWorldSocket(id, token, together, createSocket)
  const told = socket.state
  // What the socket says is newer than what was fetched, except right after a battle was handed in.
  const [handed, setHanded] = useState<WorldView | null>(null)
  const view =
    told && (!handed || told.world.battles.length >= handed.battles.length)
      ? told.world
      : (handed ?? fetched)
  const me = view?.you
  // The map the world is played on (issue #181): unknown until the world is there.
  const mapId = view?.map ?? null
  const loadMap = useCallback(
    () => (mapId === null ? new Promise<never>(() => undefined) : load(mapId)),
    [load, mapId],
  )
  const nameOf = useCallback(
    (player: string) => {
      const found = view?.players.find((each) => each.id === player)
      if (!found) return ''
      return found.name === '' ? shapes.title(found.shape) : found.name
    },
    [view, shapes],
  )

  // The battles you have seen the end of: what is played after is news on the map.
  const battles = view?.battles.length ?? null
  const [seen, setSeen] = useState<number | null>(null)
  if (seen === null && battles !== null) setSeen(battles)
  const markSeen = () => {
    setSeen(battles)
  }
  const news = useMemo(
    () => (view && seen !== null ? newsOf(t, view, seen, nameOf) : []),
    [view, seen, t, nameOf],
  )

  // The attacks and rooms of battles that are done here: the world may name them a moment longer.
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const finish = (what: string) => {
    setDone((was) => new Set([...was, what]))
  }
  const endedAt = view?.endedAt ?? null
  const reload = useCallback(() => {
    // What the world says now is newer than the answer of an earlier hand-in.
    setHanded(null)
    setAttempt((was) => was + 1)
  }, [])

  // The world of this browser is the one "Tegen een bot" offers to go on with.
  const mine = view?.you !== undefined
  useEffect(() => {
    if (mine) setLastWorld(id)
  }, [mine, id])

  const answered = (world: WorldView) => {
    setResult({ attempt, loaded: { status: 'ready', view: world } })
    setHanded(world)
  }

  const [naming, name] = useNaming(async (country) => {
    const answer = await api.nameSquire(id, token, country)
    if (answer.ok) answered(answer.value)
    // A refusal means the world isn't what the map showed: it is loaded again.
    else if (answer.error !== 'network') reload()
    // `already`: an earlier try got through and only its answer was lost.
    return answer.ok || answer.error === 'already'
  }, battles ?? 0)

  // What the world asks of you now: a battle against a bot (also one for a challenge that went
  // unanswered), or the room of a battle against a player.
  // It is taken up while the map is on: a state set while rendering, so the map never shows first.
  if (stage.kind === 'map' || stage.kind === 'asking') {
    const room = told?.room
    const asked = told?.attack
    if (room !== undefined && !done.has(room) && view && me !== undefined) {
      const fight = view.fights.find(
        ({ attacker, defender }) =>
          defender.kind === 'player' && (attacker === me || defender.id === me),
      )
      if (fight?.defender.kind === 'player') {
        const attacking = fight.attacker === me
        const other = nameOf(attacking ? fight.defender.id : fight.attacker)
        setStage({ kind: 'duel', duel: { room, country: fight.country, attacking, other } })
      }
    } else if (asked !== undefined && !done.has(asked.id)) {
      setStage({ kind: 'battle', attack: asked })
    }
  }

  // Whether the world has dropped the battle that is being played (it lapsed while you were away).
  // A state that lacks the battle only says so when it is newer than the battle: the one that has
  // been seen with it, or one of a connection made after the battle began (not one that was being
  // made then, whose first state may have been built before the attack).
  const battleId = stage.kind === 'battle' ? stage.attack.id : null
  const [began, setBegan] = useState<{ id: string; generation: number; seen: boolean } | null>(null)
  if (battleId !== null && told) {
    if (began?.id !== battleId) {
      setBegan({
        id: battleId,
        generation: socket.connection,
        seen: told.attack?.id === battleId,
      })
    } else if (!began.seen && told.attack?.id === battleId) {
      setBegan({ ...began, seen: true })
    }
  }
  const dropped =
    together &&
    battleId !== null &&
    told !== null &&
    told.attack?.id !== battleId &&
    began?.id === battleId &&
    (began.seen || socket.generation > began.generation)
  const lapsed = dropped && endedAt === null

  const attack = (country: string, helper?: string) => {
    // A second tap while the world is still answering asks for nothing more.
    if (stage.kind === 'asking') return
    markSeen()
    setRefusedHelp(null)
    setStage({ kind: 'asking' })
    // `helper` is always sent, `null` for alone: without it the world gives nobody a helper.
    void api.attack(id, token, country, helper ?? null).then((answer) => {
      if (answer.ok) {
        // A challenge: the map waits with you until the other player or their bot defends.
        if ('challenge' in answer.value) setStage({ kind: 'map' })
        else setStage({ kind: 'battle', attack: answer.value })
        return
      }
      // A squire that may not come is said on the card, over the map as the world is now.
      if (answer.error === 'helper') {
        setRefusedHelp(country)
        setStage({ kind: 'map' })
      } else setStage({ kind: 'refused', error: answer.error })
      // What the world says now may differ from what the map showed.
      if (answer.error !== 'network') reload()
    })
  }

  /** A new attack on the same country goes as one tap on its card would. */
  const again = (country: string) => {
    if (!view || me === undefined) return
    const helper = defaultHelper(worldOf(view), playedMap(view, WORLD_MAPS[view.map]), me, country)
    attack(country, helper ?? undefined)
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

  // A world that ended meanwhile shows its end, not a battle it dropped.
  if (stage.kind === 'battle' && view && !(dropped && endedAt !== null)) {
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
          finish(stage.attack.id)
          markSeen()
          setStage({ kind: 'map' })
          // The world ended with this battle: the map is for looking at, after how it ended.
          if (endedAt !== null && !together) setLooking(true)
        }}
        onAgain={again}
        onStale={reload}
        load={load}
        lapsed={lapsed}
        together={together}
      />
    )
  }

  if (stage.kind === 'duel') {
    const { country, attacking } = stage.duel
    // The world hears the result from the room itself: the question comes when it has said so.
    const won = attacking && view ? wonSquire(worldOf(view), me ?? '', country) : null
    const shape = view?.players.find((player) => player.id === me)?.shape
    return (
      <Duel
        key={stage.duel.room}
        duel={stage.duel}
        token={token}
        squire={
          won === null || shape === undefined
            ? undefined
            : { shape, naming: won === 'named' ? 'done' : naming.get(country), onName: name }
        }
        onBack={() => {
          finish(stage.duel.room)
          markSeen()
          setStage({ kind: 'map' })
        }}
        {...(roomDeps ? { deps: roomDeps } : {})}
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

  // The end, for everybody when the world has ended and for you alone when you are out of it.
  const myself = view?.players.find((player) => player.id === me)
  const out = view !== null && myself !== undefined && !isIn(worldOf(view), myself)
  if (view && (endedAt !== null || out) && !looking) {
    return (
      <section className="world-end-page" aria-label={t('world.title')}>
        <WorldEnd
          view={view}
          onLook={() => {
            setLooking(true)
          }}
          load={load}
        />
      </section>
    )
  }

  const waiting = told?.challenges.find(({ attacker }) => attacker === me)
  const challenge = told?.challenges.find(({ defender }) => defender === me)
  return (
    <WorldScreen
      mode="play"
      world={view ? worldOf(view) : null}
      me={me ?? ''}
      {...(told ? { present: new Set(told.there) } : {})}
      lost={socket.lost}
      waitingFor={waiting ? nameOf(waiting.defender) : null}
      challenge={challenge ?? null}
      onDefend={(challengeId) => {
        socket.send({ type: 'defend', challenge: challengeId })
      }}
      news={news}
      failed={loaded.status === 'failed'}
      onRetry={reload}
      onAttack={attack}
      naming={naming}
      onName={name}
      refusedHelp={refusedHelp}
      onRefusalSeen={() => {
        setRefusedHelp(null)
      }}
      onClose={leave}
      mapId={mapId}
      load={loadMap}
    />
  )
}
