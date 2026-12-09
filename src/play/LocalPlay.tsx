import { useEffect, useEffectEvent, useReducer, useState } from 'react'
import type { ReactNode } from 'react'
import { applyMove, createGame } from '../../shared/game/index.ts'
import type { Cell, GameState } from '../../shared/game/index.ts'
import { roomConfig } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { Wallpaper } from '../appearance/Wallpaper.tsx'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { Replay } from '../replay/Replay.tsx'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { navigate } from '../online/route.ts'
import { useScrollToTop } from '../online/scroll.ts'
import { Board } from './Board.tsx'
import type { Bots } from './computer.ts'
import { fieldLabel } from './field.ts'
import { usePlayMode } from './playMode.ts'
import { PlayModeButton } from './PlayModeButton.tsx'
import { usePlayerNames, shapeOf } from './players.ts'
import type { PlayerNames } from './players.ts'
import { useComputerMove } from './useComputerMove.ts'
import './Game.css'
import './PlayMode.css'

/** The shapes of a game on one screen, in the order of the players: the first one starts. */
type Shapes = readonly ShapeId[]

interface State {
  /** Which round of the evening this is; the starting player alternates with it. */
  round: number
  game: GameState
}

type Action =
  { type: 'play'; cell: Cell } | { type: 'rematch'; shapes: Shapes; field: FieldSettings }

/** The game of a round, in which the other player starts every round. */
function newGame(round: number, shapes: Shapes, field: FieldSettings): State {
  return { round, game: createGame(roomConfig(round, shapes, field)) }
}

function reducer(state: State, action: Action): State {
  if (action.type === 'rematch') return newGame(state.round + 1, action.shapes, action.field)

  const { status } = state.game
  if (status.kind !== 'playing') return state
  const result = applyMove(state.game, { player: status.next, ...action.cell })
  return result.ok ? { ...state, game: result.state } : state
}

function describe(
  t: Text,
  { nameOf }: PlayerNames,
  game: GameState,
): { player: string | null; text: string } {
  const { status } = game
  switch (status.kind) {
    case 'won':
      return { player: status.winner, text: t('status.won', { name: nameOf(status.winner) }) }
    case 'draw':
      return { player: null, text: t('status.draw') }
    case 'playing':
      return {
        player: status.next,
        text: t(game.moveCount === 0 ? 'status.starts' : 'status.turn', {
          name: nameOf(status.next),
        }),
      }
  }
}

/**
 * What the status line says in a game against bots: you are "you", a bot is called by its name
 * ("Bot 2 denkt na…"), and after a bot's move it says where it played, for who can't see the board.
 */
function describeAgainst(
  t: Text,
  bots: Bots,
  game: GameState,
): { player: string | null; text: string; moved: string | null } {
  const { status } = game
  const nameOf = (player: string) => bots.players.find(({ shape }) => shape === player)?.name
  const last = game.moves.at(-1)
  const mover = last && nameOf(last.player)
  const moved =
    last && mover !== undefined
      ? t('computer.moved', { name: mover, row: last.y + 1, column: last.x + 1 })
      : null
  switch (status.kind) {
    case 'won': {
      const winner = nameOf(status.winner)
      return {
        player: status.winner,
        text: winner === undefined ? t('status.youWon') : t('computer.won', { name: winner }),
        moved,
      }
    }
    case 'draw':
      return { player: null, text: t('status.draw'), moved }
    case 'playing': {
      const thinking = nameOf(status.next)
      const text =
        thinking === undefined
          ? t(game.moveCount === 0 ? 'status.youStart' : 'status.yourTurn')
          : t('computer.thinking', { name: thinking })
      return { player: status.next, text, moved }
    }
  }
}

/**
 * A game that is a battle of a world (docs/architecture/world.md): the screen is the same, with a
 * title, your lives next to "Jij", a way to stop, and what the world has to say in the place of the
 * buttons below a finished game, which the world's screen fills in.
 */
export interface BattleOptions {
  /** "Aanval op Frankrijk". */
  title: string
  /** Your lives, shown next to "Jij". */
  lives: ReactNode
  /** The game is over; called once, with the game the world is handed. */
  onEnd: (game: GameState) => void
  /** Stops the attack halfway, back to the map; nothing is handed in. */
  onStop: () => void
  /** What stands below a finished game; `replay` opens the replay of it. */
  end: (actions: { replay: () => void }) => ReactNode
}

interface LocalPlayProps {
  /** The players of the first round, in turn order. */
  shapes: Shapes
  field: FieldSettings
  /** Set when the other shapes are played by bots. */
  bots?: Bots
  /** Set when the game is a battle of a world: there is no rematch or going back to the choices. */
  battle?: BattleOptions
  onChooseAgain: () => void
}

/**
 * A game on this screen alone, from the first move to the next round: between people who share the
 * screen, or against bots. The engine runs here; nothing is sent or kept anywhere.
 */
export function LocalPlay({ shapes, field, bots, battle, onChooseAgain }: LocalPlayProps) {
  const [{ game }, dispatch] = useReducer(reducer, undefined, () => newGame(0, shapes, field))
  // The replay, from its start or from its summary ("Bekijk samenvatting").
  const [replaying, setReplaying] = useState<false | 'replay' | 'summary'>(false)
  // The board and its replay are two views of the screen, each starting at the top.
  useScrollToTop(replaying ? 'replay' : 'board')
  const t = useText()
  const names = usePlayerNames()
  const { player, text, moved } = bots
    ? describeAgainst(t, bots, game)
    : { ...describe(t, names, game), moved: null }
  const { status } = game
  const botTurn =
    status.kind === 'playing' && bots?.players.some(({ shape }) => shape === status.next) === true
  useComputerMove(game, bots, (cell) => {
    dispatch({ type: 'play', cell })
  })
  // A battle is handed in once, when it is over.
  const over = status.kind !== 'playing'
  const handIn = useEffectEvent(() => {
    battle?.onEnd(game)
  })
  useEffect(() => {
    if (over) handIn()
  }, [over])
  /** What a player is called in the row of the full screen mode. */
  const rowName = (shape: ShapeId) => {
    if (!bots) return names.nameOf(shape)
    return bots.players.find((bot) => bot.shape === shape)?.name ?? t('computer.you')
  }
  const {
    on: modeOn,
    attachLayer,
    attachTrigger,
    toggle: toggleMode,
    close: closeMode,
  } = usePlayMode()
  const openReplay = (to: 'replay' | 'summary') => {
    // The replay is a screen of its own, not part of the mode.
    closeMode()
    setReplaying(to)
  }

  if (replaying && game.status.kind !== 'playing') {
    return (
      <Replay
        config={game.config}
        moves={game.moves}
        startAtSummary={replaying === 'summary'}
        onClose={() => {
          setReplaying(false)
        }}
      />
    )
  }

  return (
    <section
      ref={attachLayer}
      className="game"
      aria-label={battle?.title ?? t('app.title')}
      data-play-mode={modeOn || undefined}
      data-battle={battle ? '' : undefined}
    >
      {modeOn && <Wallpaper />}
      <div className="game-info">
        {battle && <h2 className="battle-title">{battle.title}</h2>}
        {modeOn && (
          <div className="players players-row">
            {shapes.map((shape) => (
              <div key={shape} className="player" data-turn={shape === player || undefined}>
                <ShapeIcon shape={shape} size={28} decorative />
                <span>{rowName(shape)}</span>
                {battle && shape === shapes[0] && battle.lives}
              </div>
            ))}
          </div>
        )}
        <p className="game-status" role="status">
          {player !== null && <ShapeIcon shape={shapeOf(player)} size={32} decorative />}
          <span>
            {moved !== null && <span className="sr-only">{moved} </span>}
            {text}
          </span>
        </p>
        <p className="field-label">{fieldLabel(t, field)}</p>
        {bots?.players.map(({ shape, label }) => (
          <p key={shape} className="field-label">
            {label}
          </p>
        ))}
        {battle && (
          <p className="field-label battle-you">
            <span>{t('computer.you')}</span>
            {battle.lives}
          </p>
        )}
        {battle && !over && (
          <button
            type="button"
            className="rematch rematch-quiet battle-stop"
            onClick={battle.onStop}
          >
            {t('world.battle.stop')}
          </button>
        )}
        <PlayModeButton on={modeOn} toggle={toggleMode} attachTrigger={attachTrigger} />
      </div>
      <Board
        game={game}
        interactive={!botTurn}
        onPlay={(cell) => {
          dispatch({ type: 'play', cell })
        }}
      />
      {over &&
        battle?.end({
          replay: () => {
            openReplay('replay')
          },
        })}
      {over && !battle && (
        <div className="game-actions">
          <button
            type="button"
            className="rematch"
            onClick={() => {
              dispatch({ type: 'rematch', shapes, field })
            }}
          >
            {t('play.rematch')}
          </button>
          <button type="button" className="rematch rematch-quiet" onClick={onChooseAgain}>
            {t(bots ? 'computer.change' : 'play.otherShapes')}
          </button>
          <button
            type="button"
            className="rematch rematch-quiet"
            onClick={() => {
              openReplay('replay')
            }}
          >
            {t('play.replay')}
          </button>
          <button
            type="button"
            className="rematch rematch-quiet"
            onClick={() => {
              openReplay('summary')
            }}
          >
            {t('summary.show')}
          </button>
          <button
            type="button"
            className="rematch rematch-quiet"
            onClick={() => {
              closeMode()
              navigate('/')
            }}
          >
            {t('play.leave')}
          </button>
        </div>
      )}
    </section>
  )
}
