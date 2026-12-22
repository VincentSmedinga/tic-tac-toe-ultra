import { useEffect, useId, useRef, useState } from 'react'
import { hasCharacters, MAX_BOTS } from '../../shared/bots.ts'
import { PLAYER_LIMITS, seatId } from '../../shared/room.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import type { ClientMessage, ErrorCode, StateMessage } from '../../shared/protocol.ts'
import type { ShapeId } from '../../shared/shapes.ts'
import { ShapePicker } from '../play/ShapePicker.tsx'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { fieldLabel } from '../play/field.ts'
import { BotRow } from '../play/BotList.tsx'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import { keptNames, usePlayerNames } from '../play/players.ts'
import {
  clearLastRoom,
  getName,
  getShape,
  getToken,
  sanitizeName,
  setLastRoom,
  setShape,
} from './identity.ts'
import { CopyLink } from './CopyLink.tsx'
import { Link } from './Link.tsx'
import { OnlineGame } from './OnlineGame.tsx'
import { isGuest } from './guest-state.ts'
import { housePath, navigate, replaceWith, roomPath, worldPath } from './route.ts'
import { ToolsSaid } from '../play/ToolsSaid.tsx'
import { WorldLobby } from './WorldLobby.tsx'
import { useScrollToTop } from './scroll.ts'
import { isStarted } from './started.ts'
import { browserDeps, useRoom } from './useRoom.ts'
import type { RoomDeps, RoomProblem } from './useRoom.ts'
import './Online.css'

interface RoomPageProps {
  code: string
  deps?: RoomDeps
}

/**
 * What each code of the server (`ErrorCode`, plus the three the app has itself) is called to a
 * player. The server sends codes and no words, so this is the only place that turns them into text.
 */
const PROBLEMS: Record<Exclude<RoomProblem, 'you-left'>, PlainKey> = {
  'unknown-room': 'problem.unknownRoom',
  'room-full': 'problem.roomFull',
  'game-started': 'problem.gameStarted',
  left: 'problem.left',
  'room-over': 'problem.generic',
  'not-host': 'problem.notHost',
  'not-enough-players': 'problem.notEnoughPlayers',
  'seat-taken': 'problem.seatTaken',
  'too-many-bots': 'bots.most',
  replaced: 'problem.replaced',
  unreachable: 'problem.unreachable',
  'invalid-message': 'problem.generic',
  'not-joined': 'problem.generic',
  'waiting-for-opponent': 'problem.generic',
  'room-damaged': 'problem.generic',
  'country-taken': 'problem.countryTaken',
  'country-near': 'problem.countryNear',
  'country-needed': 'problem.countryNeeded',
  'world-failed': 'world.setup.failed',
  'shape-needed': 'problem.shapeNeeded',
  'shape-taken': 'problem.shapeTaken',
  'shape-locked': 'problem.shapeLocked',
  'game-over': 'problem.generic',
  'game-not-over': 'problem.generic',
  'not-your-turn': 'problem.generic',
  'out-of-bounds': 'problem.generic',
  'cell-taken': 'problem.generic',
  'no-tools': 'problem.generic',
  'tool-used': 'problem.generic',
  'bad-target': 'problem.generic',
  'app-too-old': 'problem.appTooOld',
  'no-guest': 'problem.generic',
  'no-invitation': 'problem.noInvitation',
}

/** A room: waiting for the other player, and then the two of you together. */
export function RoomPage({ code, deps = browserDeps }: RoomPageProps) {
  const t = useText()
  const [identity] = useState(() => ({
    token: getToken(),
    name: sanitizeName(getName()),
    shape: getShape(),
  }))
  const { connection, state, problem, refused, retry, send } = useRoom(code, identity, deps)

  const world = state?.lobby?.world
  // Remember the room once there is a seat in it, so that the start screen can lead back to it;
  // forget it when it is gone or full, or when this player has left it, since going back would
  // only show that.
  // A guest has no seat: there is nothing to come back to.
  const seated = state !== null && !isGuest(state)
  useEffect(() => {
    if (problem === 'you-left') clearLastRoom()
    else if (seated && world === undefined) setLastRoom(code)
    else if (
      problem === 'unknown-room' ||
      problem === 'room-full' ||
      problem === 'game-started' ||
      problem === 'left'
    )
      clearLastRoom()
  }, [seated, problem, code, world])

  // The room has let this player go: back to the house it was made from, or to the start.
  const house = state?.house
  useEffect(() => {
    if (problem === 'you-left') navigate(house === undefined ? '/' : housePath(house))
  }, [problem, house])

  // Remember the shape this browser plays with, so that the next room asks for it again.
  const myShape = state?.players.find((player) => player.id === state.you)?.shape
  useEffect(() => {
    if (myShape) setShape(myShape)
  }, [myShape])

  // The room has made its world: that is where everybody goes, and back doesn't come here again.
  useEffect(() => {
    if (world === undefined) return
    clearLastRoom()
    replaceWith(worldPath(world))
  }, [world])

  if (problem === 'you-left') return null

  // While a connection that was lost is tried again, the game stays on screen; only a problem
  // that trying again won't solve (or one before the room ever answered) takes the page.
  if (problem !== null && (state === null || problem !== 'unreachable')) {
    // Trying again only helps when the problem is the connection, not the room.
    const canRetry =
      problem === 'replaced' || problem === 'unreachable' || problem === 'invalid-message'
    return (
      <div className="room">
        <p className="message" role="alert">
          {t(PROBLEMS[problem])}
        </p>
        <div className="actions">
          {canRetry && (
            <button type="button" className="button button-primary" onClick={retry}>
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

  if (state === null) {
    if (connection === 'closed') return <Lost onRetry={retry} />
    return (
      <p className="room" role="status">
        {t('room.connecting')}
      </p>
    )
  }

  const lostBanner =
    connection !== 'open' ? <Lost onRetry={retry} connecting={connection === 'connecting'} /> : null

  return (
    <div className="room">
      {isStarted(state) ? (
        // The game takes the banner in with it, so that it shows over the whole screen too.
        <OnlineGame
          state={state}
          send={send}
          banner={lostBanner}
          connected={connection === 'open'}
        />
      ) : (
        <>
          {lostBanner}
          {state.lobby ? (
            <WorldLobby state={state} send={send} refused={refused} />
          ) : (
            <Lobby state={state} send={send} refused={refused} />
          )}
        </>
      )}
    </div>
  )
}

/**
 * Whether the one who made the room may put a bot on a free seat now: at most `MAX_BOTS`, and a seat
 * stays free for a second person while there isn't one (as the room decides, `addBot` in
 * server/room-logic.ts).
 */
function botSeats(state: StateMessage): {
  bots: number
  people: number
  free: number
  canAdd: boolean
} {
  const bots = state.players.filter((player) => player.ai !== undefined).length
  const people = state.players.length - bots
  const free = state.seats - state.players.length
  const canAdd = free > 0 && bots < MAX_BOTS && people + free - 1 >= PLAYER_LIMITS.min
  return { bots, people, free, canAdd }
}

/** The room before the game: the code, who is here, and everybody choosing their shape. */
export function Lobby({
  state,
  send,
  refused,
}: {
  state: StateMessage
  send: (message: ClientMessage) => void
  refused: ErrorCode | null
}) {
  const t = useText()
  useScrollToTop('lobby')
  const { list } = useFormat()
  const mine = state.players.find((player) => player.id === state.you)
  const host = state.players[0]
  const isHost = host?.id === state.you
  const { bots, people, free, canAdd } = botSeats(state)
  const everyoneChose = state.players.every((player) => player.shape !== undefined)
  const stillChoosing = state.players.filter((player) => player.shape === undefined)

  // The shapes the other people have, so that those can't be picked: with whose they are. A bot's
  // shape can: the bot takes another one.
  const taken: Partial<Record<ShapeId, string>> = {}
  for (const player of state.players) {
    if (player.id !== state.you && player.shape && player.ai === undefined)
      taken[player.shape] = player.name ?? t('player.someone')
  }

  // Who sets up the bots, said to everybody else while bots can still come or change.
  const botsBy =
    !isHost && (canAdd || (bots > 0 && free > 0))
      ? host?.name === undefined
        ? t('room.botsByFirst')
        : t('room.botsBy', { name: host.name })
      : null

  let status = t('room.status.waitSecond')
  if (people >= 2) {
    if (mine?.shape === undefined) status = t('room.status.pickShape')
    else if (!everyoneChose)
      status = t('room.status.choosing', {
        names: list(stillChoosing.map((player) => player.name ?? t('player.somePlayer'))),
        count: stillChoosing.length,
      })
    else if (free > 0 && isHost) status = t('room.status.startNow', { count: free })
    else if (free > 0)
      status =
        host?.name === undefined
          ? t('room.status.waitFirst')
          : t('room.status.waitHost', { name: host.name })
  } else if (state.seats > 2) {
    status = t('room.status.waitMore')
  }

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
        {state.seats > 2
          ? t('room.fieldSeats', { field: fieldLabel(t, state.field), seats: state.seats })
          : t('room.field', { field: fieldLabel(t, state.field) })}
      </p>
      {state.tools && <ToolsSaid />}
      {free > 0 && <ShareLink code={state.code} several={state.seats > 2} />}
      <Players state={state} send={isHost ? send : null} canAdd={canAdd} />
      {isHost && bots >= MAX_BOTS && <p className="field-tip">{t('bots.most')}</p>}
      {isHost && free > 0 && bots < MAX_BOTS && !canAdd && (
        <p className="field-tip">{t('room.seatForPerson')}</p>
      )}
      {refused === 'seat-taken' && (
        <p className="message" role="alert">
          {t('problem.seatTaken')}
        </p>
      )}
      <ShapePicker
        label={t('room.pickShape')}
        value={mine?.shape ?? null}
        taken={taken}
        onChange={(shape) => {
          send({ type: 'choose', shape })
        }}
      />
      <p role="status">{botsBy === null ? status : `${botsBy} ${status}`}</p>
      {isHost && free > 0 && people >= 2 && (
        <button
          type="button"
          className="button button-primary"
          disabled={!everyoneChose}
          onClick={() => {
            send({ type: 'start' })
          }}
        >
          {t('room.start', { count: state.players.length })}
        </button>
      )}
    </>
  )
}

/** The connection is gone; it is tried again by itself, and a button does it now. */
export function Lost({
  onRetry,
  connecting = false,
}: {
  onRetry: () => void
  connecting?: boolean
}) {
  const t = useText()
  return (
    <div className="lost" role="alert">
      <p>{connecting ? t('room.lost.connecting') : t('room.lost.broken')}</p>
      <button type="button" className="button button-primary" onClick={onRetry}>
        {t('room.lost.retry')}
      </button>
    </div>
  )
}

/**
 * Who has a seat, seat by seat: a person with their shape (once chosen) and their name if they gave
 * one, a bot with its level and character, and the seats that are still free. The one who made the
 * room (`send` given) can put a bot on a free seat and open a bot's row to change it.
 */
function Players({
  state,
  send,
  canAdd,
}: {
  state: StateMessage
  send: ((message: ClientMessage) => void) | null
  canAdd: boolean
}) {
  const t = useText()
  const { nameOf } = usePlayerNames()
  const shapeNames = useShapeNames()
  const [open, setOpen] = useState<string | null>(null)
  const freeId = useId()
  // The seat whose bot row, or whose "Bot hier", gets the focus once the room has said it is there:
  // after "Bot hier" the new bot, after "Weghalen" the seat that is free again.
  const focusNext = useRef<{ seat: string; to: 'bot' | 'free' } | null>(null)
  // The seat "Bot hier" was tapped on, in the state it was tapped in: a second tap before the room
  // answers would ask for a bot on the seat the first one is getting, and say it is taken.
  const asked = useRef<{ seat: string; state: StateMessage } | null>(null)
  const focusIfNext = (seat: string, to: 'bot' | 'free') => (element: HTMLButtonElement | null) => {
    if (element && focusNext.current?.seat === seat && focusNext.current.to === to) {
      focusNext.current = null
      element.focus()
    }
  }
  // "Bot", or "Bot 1", "Bot 2" … in seat order, as a kept game names them.
  const botNames = keptNames(t, state.players)
  const characters = hasCharacters(state.field)
  const shapes = state.players.flatMap(({ shape }) => (shape === undefined ? [] : [shape]))
  return (
    <div className="players">
      {Array.from({ length: state.seats }, (_, index) => {
        const id = seatId(index)
        const player = state.players.find((candidate) => candidate.id === id)
        if (player === undefined) {
          const textId = `${freeId}-${id}`
          return (
            <div key={id} className="player player-free">
              <span className="shape-blank" aria-hidden="true" />
              <span id={textId} className="player-text">
                {t('room.freeSeat', { number: index + 1 })}
              </span>
              {send && canAdd && (
                <button
                  ref={focusIfNext(id, 'free')}
                  type="button"
                  className="bot-here"
                  aria-describedby={textId}
                  onClick={() => {
                    if (asked.current?.seat === id && asked.current.state === state) return
                    asked.current = { seat: id, state }
                    focusNext.current = { seat: id, to: 'bot' }
                    send({ type: 'add-bot', seat: id })
                  }}
                >
                  {t('room.botHere')}
                </button>
              )}
            </div>
          )
        }
        const { shape, ai } = player
        if (ai !== undefined && shape !== undefined) {
          const name = botNames.get(id) ?? t('player.bot')
          const level = t(LEVEL_NAMES[ai.level])
          const character = t(CHARACTER_NAMES[ai.character])
          if (send) {
            return (
              <BotRow
                key={id}
                as="div"
                seat={{ shape, level: ai.level, character: ai.character }}
                name={name}
                field={state.field}
                without={shapes.filter((other) => other !== shape)}
                open={open === id}
                attach={focusIfNext(id, 'bot')}
                onToggle={() => {
                  setOpen(open === id ? null : id)
                }}
                onChange={(change) => {
                  send({ type: 'change-bot', seat: id, ...change })
                }}
                onRemove={() => {
                  setOpen(null)
                  focusNext.current = { seat: id, to: 'free' }
                  send({ type: 'remove-bot', seat: id })
                }}
              />
            )
          }
          // Everybody else sees how the bot plays, as plain text.
          return (
            <div key={id} className="player">
              <ShapeIcon shape={shape} size={32} decorative />
              <span className="bot-row-text" aria-hidden="true">
                <span className="bot-row-name">{name}</span>
                <span className="bot-row-summary">
                  {characters ? t('bots.summary', { level, character }) : level}
                </span>
              </span>
              <span className="sr-only">
                {characters
                  ? t('room.bot', { name, level, character })
                  : t('room.botLevel', { name, level })}
              </span>
            </div>
          )
        }
        const label =
          shape === undefined
            ? (player.name ?? t('player.anonymous'))
            : player.name === undefined
              ? nameOf(shape)
              : t('player.withShape', { name: player.name, shape: shapeNames.name(shape) })
        // What else there is to say about this player, in a row: the dash is punctuation, every
        // word of it comes from the dictionary.
        const notes = [
          player.id === state.you && t('player.you'),
          shape === undefined && t('player.choosing'),
          !player.connected && t('player.disconnected'),
        ].filter(Boolean)
        return (
          <div key={id} className="player">
            {shape ? (
              <ShapeIcon shape={shape} size={32} decorative />
            ) : (
              <span className="shape-blank" aria-hidden="true" />
            )}
            <span>{[label, ...notes].join(' – ')}</span>
          </div>
        )
      })}
    </div>
  )
}

function ShareLink({ code, several }: { code: string; several: boolean }) {
  const t = useText()
  return (
    <CopyLink
      link={`${window.location.origin}${roomPath(code)}`}
      lead={t(several ? 'room.share.others' : 'room.share.opponent')}
    />
  )
}
