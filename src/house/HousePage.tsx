import { useEffect, useRef, useState } from 'react'
import type { ReactNode, SyntheticEvent } from 'react'
import type { HouseClientMessage, HouseState } from '../../shared/house-protocol.ts'
import { MAX_NAME_LENGTH } from '../../shared/protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import type { ShapeId } from '../../shared/shapes.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import { CopyLink } from '../online/CopyLink.tsx'
import {
  clearLastHouse,
  getLastHouse,
  getName,
  getShape,
  getToken,
  sanitizeName,
  setLastHouse,
  setName,
  setShape,
} from '../online/identity.ts'
import { Link } from '../online/Link.tsx'
import { housePath, navigate, roomPath } from '../online/route.ts'
import { Lost } from '../online/RoomPage.tsx'
import { useScrollToTop } from '../online/scroll.ts'
import { botName } from '../play/computer.ts'
import { ShapePicker } from '../play/ShapePicker.tsx'
import { HouseGames } from './HouseGames.tsx'
import { InvitationCard, InviteForm, PlayingCard } from './Invite.tsx'
import type { InviteHandle } from './Invite.tsx'
import { nameOf } from './names.ts'
import { People } from './People.tsx'
import { worldApi } from '../world/api.ts'
import { browserHouseDeps, isNotice, useHouse } from './useHouse.ts'
import type { HouseDeps, HouseIdentity, HouseNotice, HouseProblem } from './useHouse.ts'
import '../online/Online.css'
import './House.css'

interface HousePageProps {
  code: string
  deps?: HouseDeps
}

/** What each problem of a house is called; the server sends codes and no words. */
const PROBLEMS: Record<HouseProblem, PlainKey> = {
  'unknown-house': 'problem.unknownHouse',
  'house-full': 'problem.houseFull',
  'shape-taken': 'problem.houseShapeTaken',
  replaced: 'problem.replaced',
  removed: 'problem.houseRemoved',
  unreachable: 'problem.houseUnreachable',
  'invalid-message': 'problem.generic',
  'not-joined': 'problem.generic',
  'not-free': 'problem.houseNotFree',
  'shape-needed': 'problem.shapeNeeded',
  'no-invitation': 'problem.noInvitation',
  'invitation-off': 'problem.invitationOff',
  'no-room': 'problem.noRoom',
}

/**
 * A house: first who you are (a name is needed here, the one of last time is filled in), then who
 * else has the house open and the shape you have in it.
 */
export function HousePage({ code, deps = browserHouseDeps }: HousePageProps) {
  const t = useText()
  const [identity, setIdentity] = useState<HouseIdentity | null>(null)
  const { connection, state, problem, retry, send } = useHouse(code, identity, deps)

  // Remember the house once you are in it, so that the start screen leads back; forget it when it is
  // gone, and when somebody took you out of it.
  const inside = state !== null
  useEffect(() => {
    if (problem === 'removed') {
      if (getLastHouse() === code) clearLastHouse()
    } else if (inside) setLastHouse(code)
    else if (problem === 'unknown-house') clearLastHouse()
  }, [inside, problem, code])

  // The shape you have in the house is the one a room and the next house ask for.
  const mine = state?.members.find((member) => member.id === state.you)?.shape
  useEffect(() => {
    if (mine) setShape(mine)
  }, [mine])

  // The room of an invitation this person said yes to (or made) is made: everybody goes there.
  const expectingRoom = useRef(false)
  useEffect(() => {
    if (!state) return
    if (state.room !== undefined && expectingRoom.current) {
      expectingRoom.current = false
      navigate(roomPath(state.room))
      return
    }
    const invitation = state.invitation
    if (invitation) {
      const mine = invitation.people.find((person) => person.id === state.you)
      expectingRoom.current = invitation.from === state.you || mine?.answer === 'yes'
    }
  }, [state])
  useEffect(() => {
    if (problem === 'invitation-off' || problem === 'no-room') expectingRoom.current = false
  }, [problem])

  // The played games of the house, from the archive: asked for again whenever the house says it
  // has one more.
  const kept = state?.played
  const [played, setPlayed] = useState<{ games: GameSummary[] | null; failed: boolean }>({
    games: null,
    failed: false,
  })
  useEffect(() => {
    if (kept === undefined) return
    let active = true
    deps.api.houseGames(code).then(
      (games) => {
        if (active) setPlayed({ games, failed: false })
      },
      () => {
        if (active) setPlayed((before) => ({ ...before, failed: true }))
      },
    )
    return () => {
      active = false
    }
  }, [code, kept, deps])

  // How each world in the list goes, asked of the world itself whenever the list changes.
  const worldIds = (state?.worlds ?? []).map(({ id }) => id).join(' ')
  const [worlds, setWorlds] = useState<Readonly<Record<string, WorldView | 'failed'>>>({})
  useEffect(() => {
    if (worldIds === '') return
    let active = true
    const api = deps.worlds ?? worldApi
    for (const id of worldIds.split(' ')) {
      void api.getWorld(id, null).then((answer) => {
        if (active)
          setWorlds((before) => ({ ...before, [id]: answer.ok ? answer.value : 'failed' }))
      })
    }
    return () => {
      active = false
    }
  }, [worldIds, deps])

  if (identity === null) {
    return (
      <HouseEnter
        code={code}
        onEnter={(name) => {
          setName(name)
          setIdentity({ token: getToken(), name, shape: getShape() })
        }}
      />
    )
  }

  const stops = problem !== null && !isNotice(problem)
  if (stops && (state === null || problem !== 'unreachable')) {
    return <HouseStopped problem={problem} onRetry={retry} />
  }

  if (state === null) {
    if (connection === 'closed') return <Lost onRetry={retry} />
    return (
      <p className="room" role="status">
        {t('house.connecting')}
      </p>
    )
  }

  return (
    <HouseView
      state={state}
      send={send}
      played={played.games}
      playedFailed={played.failed}
      worlds={worlds}
      problem={isNotice(problem) ? problem : null}
      banner={
        connection === 'open' ? null : (
          <Lost onRetry={retry} connecting={connection === 'connecting'} />
        )
      }
    />
  )
}

interface HouseEnterProps {
  code: string
  onEnter: (name: string) => void
}

/** Who you are, before you come in: the name of last time is filled in, and may be changed. */
export function HouseEnter({ code, onEnter }: HouseEnterProps) {
  const t = useText()
  const [name, setNameState] = useState(getName)
  const [missing, setMissing] = useState(false)

  function enter(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const clean = sanitizeName(name)
    if (clean === '') {
      setMissing(true)
      return
    }
    onEnter(clean)
  }

  return (
    <div className="room house">
      <form className="choice choice-primary" aria-labelledby="house-enter-title" onSubmit={enter}>
        <h2 id="house-enter-title">{t('house.enter.title')}</h2>
        <p>{t('house.enter.body', { code })}</p>
        <div className="field">
          <label htmlFor="house-name">{t('house.enter.name')}</label>
          <input
            id="house-name"
            type="text"
            autoComplete="nickname"
            maxLength={MAX_NAME_LENGTH}
            value={name}
            aria-invalid={missing}
            aria-describedby={missing ? 'house-name-missing' : undefined}
            onChange={(event) => {
              setNameState(event.target.value)
              setMissing(false)
            }}
          />
        </div>
        {missing && (
          <p id="house-name-missing" className="message" role="alert">
            {t('house.enter.nameNeeded')}
          </p>
        )}
        <button type="submit" className="button button-primary">
          {t('house.enter.button')}
        </button>
      </form>
    </div>
  )
}

/**
 * The house is over for this page: why, the way back to the start, and trying again where that can
 * help. Somebody who was removed has only the way back.
 */
export function HouseStopped({ problem, onRetry }: { problem: HouseProblem; onRetry: () => void }) {
  const t = useText()
  useScrollToTop('stopped')
  const canRetry =
    problem === 'replaced' || problem === 'unreachable' || problem === 'invalid-message'
  return (
    <div className="room house">
      <p className="message" role="alert">
        {t(PROBLEMS[problem])}
      </p>
      <div className="actions">
        {canRetry && (
          <button type="button" className="button button-primary" onClick={onRetry}>
            {t('common.retry')}
          </button>
        )}
        <Link to="/" className="button">
          {t('nav.back')}
        </Link>
      </div>
    </div>
  )
}

interface HouseViewProps {
  state: HouseState
  send: (message: HouseClientMessage) => void
  /** Something the house refused, or news about an invitation. */
  problem?: HouseNotice | null
  /** The connection is gone for a moment: said above everything. */
  banner?: ReactNode
  /** The games played in the rooms of the house, newest first; null while they are fetched. */
  played?: readonly GameSummary[] | null
  /** The played games could not be fetched. */
  playedFailed?: boolean
  /** How each world in the house's list goes, by its id; missing while it is asked. */
  worlds?: Readonly<Record<string, WorldView | 'failed'>>
}

/**
 * The house from the inside: its code to pass on, an invitation, who is there, starting a game, your
 * shape, and the games of the house.
 */
export function HouseView({
  state,
  send,
  problem = null,
  banner = null,
  played = null,
  playedFailed = false,
  worlds = {},
}: HouseViewProps) {
  const t = useText()
  useScrollToTop('house')
  const inviteForm = useRef<InviteHandle>(null)
  const mine = state.members.find((member) => member.id === state.you)

  // The shapes the others have can't be picked: with whose they are.
  const taken: Partial<Record<ShapeId, string>> = {}
  for (const member of state.members) {
    if (member.id !== state.you && member.shape) taken[member.shape] = nameOf(t, member)
  }
  // And the bots of the games being played or between two rounds: "Bot", or "Bot 1", "Bot 2" … in
  // their game.
  const botGroups = [
    ...(state.games ?? []).map((game) => game.bots ?? []),
    ...(state.between ?? []),
  ]
  for (const bots of botGroups) {
    for (const [index, shape] of bots.entries()) taken[shape] ??= botName(t, index, bots.length)
  }

  return (
    <div className="room house">
      {banner}
      <h2>{t('house.title')}</h2>
      <p
        className="room-code"
        aria-label={t('house.code', { digits: state.code.split('').join(' ') })}
      >
        {state.code}
      </p>
      <CopyLink
        link={`${window.location.origin}${housePath(state.code)}`}
        lead={t('house.share')}
      />
      {problem && (
        <p className="message" role="alert">
          {t(PROBLEMS[problem])}
        </p>
      )}
      {state.room !== undefined && <PlayingCard room={state.room} />}
      <InvitationCard state={state} send={send} />
      <People
        state={state}
        send={send}
        onInvite={(id) => {
          inviteForm.current?.pick(id)
        }}
      />
      {mine?.status === 'free' &&
        state.members.length >= 2 &&
        (mine.shape === undefined ? (
          <p>{t('house.invite.needShape')}</p>
        ) : (
          <InviteForm ref={inviteForm} state={state} send={send} />
        ))}
      {mine?.status === 'free' && (
        <ShapePicker
          label={t('house.pickShape')}
          value={mine.shape ?? null}
          taken={taken}
          onChange={(shape) => {
            send({ type: 'choose', shape })
          }}
        />
      )}
      <HouseGames state={state} played={played} failed={playedFailed} worlds={worlds} />
    </div>
  )
}
