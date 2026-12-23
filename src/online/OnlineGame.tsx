import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import type { ReactNode } from 'react'
import { createGame, replayGame } from '../../shared/game/index.ts'
import type { GameState } from '../../shared/game/index.ts'
import type { ClientMessage, StateMessage } from '../../shared/protocol.ts'
import { Wallpaper } from '../appearance/Wallpaper.tsx'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { Board } from '../play/Board.tsx'
import { fieldLabel } from '../play/field.ts'
import { usePlayMode } from '../play/playMode.ts'
import { PlayModeButton } from '../play/PlayModeButton.tsx'
import { PlayerTools } from '../play/PlayerTools.tsx'
import { ToolActions } from '../play/ToolActions.tsx'
import { afterTool, toolSaid, toolStatus } from '../play/toolText.ts'
import { useTools } from '../play/useTools.ts'
import { useShapeNames } from '../shapes/names.ts'
import { opponentLabel } from '../play/computer.ts'
import { keptNames, usePlayerNames, shapeOf } from '../play/players.ts'
import type { KeptPlayer, PlayerNames } from '../play/players.ts'
import { Replay } from '../replay/Replay.tsx'
import { recordGame } from '../stats/playStyleRecord.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { GuestArrivals, GuestInvitation, Guests } from './Guests.tsx'
import { isGuest } from './guest-state.ts'
import type { StartedState } from './started.ts'
import { useScrollToTop } from './scroll.ts'
import '../play/Game.css'
import '../play/PlayMode.css'
import './Online.css'

interface OnlineGameProps {
  state: StartedState
  send: (message: ClientMessage) => void
  /** What the room has to say about its connection: it goes with the game, also over the whole screen. */
  banner?: ReactNode
  /** Whether the connection to the room is open: leaving needs the room, so it waits for it. */
  connected?: boolean
  /** The game is a battle of a world: its own title and end, and no rematch or leaving. */
  battle?: BattleOptions
}

/** What a world's battle between two players shows instead of a room's own (issue #159). */
export interface BattleOptions {
  /** "Aanval op België". */
  title: string
  /** What the end of the battle says and offers, under the board. */
  end: ReactNode
}

/**
 * The name a player goes by: the one they typed, "Bot 2" for a bot, or their shape ("Kruis").
 * `shape` is the player of the game.
 */
function displayName(t: Text, state: StateMessage, { nameOf }: PlayerNames, shape: string): string {
  return roomNames(t, state).get(shape) ?? nameOf(shape)
}

/** The players of the room by shape, with their typed names and bots, as a kept game has them. */
function roomPlayers(state: StateMessage): KeptPlayer[] {
  return state.players.flatMap(({ shape, name, ai }) =>
    shape === undefined ? [] : [{ id: shape, name, ai }],
  )
}

/** What the players of the room are called besides their shape: "Anna", "Bot 2", in seat order. */
function roomNames(t: Text, state: StateMessage): Map<string, string> {
  return keptNames(t, roomPlayers(state))
}

/** Whether this shape is a bot's. */
function isBotShape(state: StateMessage, shape: string): boolean {
  return state.players.some((player) => player.shape === shape && player.ai !== undefined)
}

/** The shape of the player who reads this. */
function myShapeOf(state: StateMessage): string | undefined {
  return state.players.find((player) => player.id === state.you)?.shape
}

/** Stands in for a message that doesn't replay, which has no tools to use. */
const NO_GAME = createGame({ width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] })

/** What the status line says, from the point of view of the player who reads it. */
function statusText(t: Text, names: PlayerNames, state: StateMessage, game: GameState): string {
  const { status } = game
  if (status.kind === 'draw') return t('status.draw')
  if (status.kind === 'won') {
    return status.winner === myShapeOf(state)
      ? t('status.youWon')
      : t('status.won', { name: displayName(t, state, names, status.winner) })
  }
  const yours = status.next === myShapeOf(state)
  if (game.config.tools) {
    const whose = yours ? 'yours' : isBotShape(state, status.next) ? 'thinking' : 'turn'
    const after = afterTool(t, game, whose, displayName(t, state, names, status.next))
    if (after !== null) return after
  }
  const starts = game.moveCount === 0
  if (yours) return t(starts ? 'status.youStart' : 'status.yourTurn')
  const name = displayName(t, state, names, status.next)
  // A bot's turn is the room thinking for it, as on the screen against bots.
  if (isBotShape(state, status.next)) return t('computer.thinking', { name })
  return t(starts ? 'status.starts' : 'status.turn', { name })
}

/** The game of a room: both players, whose turn it is, the board, and a rematch at the end. */
export function OnlineGame({ state, send, banner, connected = true, battle }: OnlineGameProps) {
  const t = useText()
  const {
    on: modeOn,
    attachLayer,
    attachTrigger,
    toggle: toggleMode,
    close: closeMode,
  } = usePlayMode()
  const { list } = useFormat()
  const names = usePlayerNames()
  // The round whose replay is open (so a rematch can't leave it open for the next round), and
  // whether it opens on its summary.
  const [replay, setReplay] = useState<{ round: number; summary: boolean } | null>(null)
  const replayRound = replay?.round
  // The round in which "Stoppen" asked its question, so that the next round starts without it.
  const [leavingRound, setLeavingRound] = useState<number | null>(null)
  // The answer that keeps you here has the focus: leaving is for good.
  const focusStay = useCallback((node: HTMLButtonElement | null) => {
    node?.focus()
  }, [])
  const shapeNames = useShapeNames()
  // The game and its replay are two views of the room, each starting at the top.
  useScrollToTop(replayRound === state.round ? 'replay' : 'game')
  const replayed = replayGame(state.config, state.moves)
  // Whose tools this screen may use: your own, on your turn and while the room can be reached.
  const mine = myShapeOf(state)
  const tools = useTools(
    replayed.ok ? replayed.state : NO_GAME,
    replayed.ok &&
      connected &&
      state.lost === undefined &&
      replayed.state.status.kind === 'playing' &&
      replayed.state.status.next === mine
      ? replayed.state.status.next
      : null,
    ({ x, y, kind }) => {
      send({ type: 'move', x, y, kind })
    },
  )
  // The device keeps a finished game of its player, to tell how they play; the same game only once.
  const over = replayed.ok && replayed.state.status.kind !== 'playing'
  const keep = useEffectEvent(() => {
    if (mine !== undefined) recordGame({ config: state.config, moves: state.moves, seat: mine })
  })
  useEffect(() => {
    if (over) keep()
  }, [over, state.round, state.moves.length])
  if (!replayed.ok) {
    // The room only sends moves that replay, so this is a message that came out wrong.
    return (
      <>
        {banner}
        <p className="message" role="alert">
          {t('online.broken')}
        </p>
      </>
    )
  }
  const game = replayed.state
  // A rematch started by the other player ends the replay: there is a new game to play.
  if (replayRound === state.round && game.status.kind !== 'playing') {
    return (
      <>
        {banner}
        <Replay
          config={state.config}
          moves={state.moves}
          players={roomPlayers(state)}
          startAtSummary={replay?.summary === true}
          onClose={() => {
            setReplay(null)
          }}
        />
      </>
    )
  }
  // A battle one of the two lost by being away is over, though its game never ended.
  const forfeited = state.lost !== undefined
  const myTurn =
    game.status.kind === 'playing' && game.status.next === myShapeOf(state) && !forfeited
  // A bot is never away: the room plays it.
  const away = state.players.filter(
    (player) =>
      player.id !== state.you &&
      !player.connected &&
      player.left !== true &&
      player.ai === undefined,
  )
  const gone = state.players.filter((player) => player.left === true)
  // Fewer than two people left: nobody to play with, so the room is over (the server refuses a
  // rematch); bots don't count.
  const roomOver =
    state.players.filter((player) => player.left !== true && player.ai === undefined).length < 2
  const botLabels = state.players.flatMap(({ shape, ai }) =>
    shape === undefined || ai === undefined || !state.config.players.includes(shape)
      ? []
      : [
          {
            shape,
            label: opponentLabel(t, displayName(t, state, names, shape), ai, state.field),
          },
        ],
  )
  const leaving = leavingRound === state.round
  // A guest watches: no move, no rematch, and stopping is possible at any time.
  const guest = isGuest(state)
  const stopWatching = (
    <button
      type="button"
      className="rematch rematch-quiet"
      disabled={!connected}
      onClick={() => {
        closeMode()
        send({ type: 'leave' })
      }}
    >
      {t('guests.stop')}
    </button>
  )

  const toPlay = game.status.kind === 'playing' ? game.status.next : undefined
  // Whoever left before this round is not in it any more.
  const inRound = state.players.flatMap((player) => {
    const { shape } = player
    if (shape === undefined || !state.config.players.includes(shape)) return []
    const name = displayName(t, state, names, shape)
    return [
      {
        id: player.id,
        shape,
        name: player.id === state.you ? t('player.youShort', { name }) : name,
        you: player.id === state.you,
      },
    ]
  })

  const toolNames = {
    shapes: shapeNames,
    nameOf: (side: string) => displayName(t, state, names, side),
  }
  const said = game.config.tools && tools.held === null ? toolSaid(t, game, toolNames) : null

  return (
    <section
      ref={attachLayer}
      className="game online-game"
      aria-label={t('online.label')}
      data-play-mode={modeOn || undefined}
      data-tools={game.config.tools}
    >
      {modeOn && <Wallpaper />}
      <div className="game-info">
        {banner}
        {battle && <h2 className="battle-title">{battle.title}</h2>}

        {game.config.tools ? (
          <PlayerTools
            game={game}
            players={inRound.map(({ shape, name, you }) => ({ id: shape, name, you }))}
            use={tools}
          />
        ) : (
          <div className="players players-row">
            {inRound.map(({ id, shape, name }) => (
              <div
                key={id}
                className="player"
                data-you={id === state.you || undefined}
                data-turn={shape === toPlay || undefined}
              >
                <ShapeIcon shape={shape} size={28} decorative />
                <span>{name}</span>
              </div>
            ))}
          </div>
        )}

        <Guests state={state} send={send} />
        <GuestArrivals state={state} />

        {away.length > 0 && !forfeited && (
          <p className="message" role="status">
            {t('online.away', {
              names: list(away.map((player) => displayName(t, state, names, player.shape ?? ''))),
              count: away.length,
            })}
          </p>
        )}

        {gone.length > 0 && (
          <p className="message" role="status">
            {t('online.left', {
              names: list(gone.map((player) => displayName(t, state, names, player.shape ?? ''))),
              count: gone.length,
            })}
          </p>
        )}

        <p className="game-status" role="status" hidden={forfeited}>
          {game.status.kind !== 'draw' && (
            <ShapeIcon
              shape={shapeOf(game.status.kind === 'won' ? game.status.winner : game.status.next)}
              size={32}
              decorative
            />
          )}
          <span>
            {said !== null && <span className="sr-only">{said} </span>}
            {toolStatus(t, toolNames, tools) ?? statusText(t, names, state, game)}
          </span>
        </p>

        {guest && <p className="field-label">{t('guests.you')}</p>}
        <p className="field-label">{fieldLabel(t, state.field)}</p>
        {botLabels.map(({ shape, label }) => (
          <p key={shape} className="field-label">
            {label}
          </p>
        ))}
        <PlayModeButton on={modeOn} toggle={toggleMode} attachTrigger={attachTrigger} />
      </div>

      <Board
        game={game}
        interactive={myTurn}
        aim={tools.board}
        onPlay={(cell) => {
          send({ type: 'move', x: cell.x, y: cell.y })
        }}
      />

      {game.config.tools && !guest && game.status.kind === 'playing' && !forfeited && (
        <ToolActions tools={tools} />
      )}

      {battle && (game.status.kind !== 'playing' || forfeited) && battle.end}

      <GuestInvitation state={state} send={send} />

      {guest && game.status.kind === 'playing' && (
        <div className="game-actions">{stopWatching}</div>
      )}

      {!battle && game.status.kind !== 'playing' && !leaving && (
        <div className="game-actions">
          {!roomOver && !guest && (
            <button
              type="button"
              className="rematch"
              onClick={() => {
                send({ type: 'rematch' })
              }}
            >
              {t('play.rematch')}
            </button>
          )}
          <button
            type="button"
            className="rematch rematch-quiet"
            onClick={() => {
              // The replay is a screen of its own, not part of the mode.
              closeMode()
              setReplay({ round: state.round, summary: false })
            }}
          >
            {t('play.replay')}
          </button>
          {!game.config.tools && (
            <button
              type="button"
              className="rematch rematch-quiet"
              onClick={() => {
                closeMode()
                setReplay({ round: state.round, summary: true })
              }}
            >
              {t('summary.show')}
            </button>
          )}
          {guest ? (
            stopWatching
          ) : (
            <button
              type="button"
              className="rematch rematch-quiet"
              disabled={!connected}
              onClick={() => {
                setLeavingRound(state.round)
              }}
            >
              {t('play.leave')}
            </button>
          )}
        </div>
      )}

      {!battle && game.status.kind !== 'playing' && leaving && (
        <div className="game-actions leave-question" role="group" aria-labelledby="leave-question">
          <p id="leave-question">{t('online.leave.question')}</p>
          <button
            type="button"
            className="rematch rematch-quiet"
            disabled={!connected}
            onClick={() => {
              closeMode()
              send({ type: 'leave' })
            }}
          >
            {t('play.leave')}
          </button>
          <button
            type="button"
            className="rematch"
            ref={focusStay}
            onClick={() => {
              setLeavingRound(null)
            }}
          >
            {t('online.leave.stay')}
          </button>
        </div>
      )}
    </section>
  )
}
