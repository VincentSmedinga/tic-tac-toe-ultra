import { useEffect, useEffectEvent, useReducer, useState } from 'react'
import type { ReactNode } from 'react'
import { applyMove, createGame, mover } from '../../shared/game/index.ts'
import type { BotMove, GameState, PlayerId } from '../../shared/game/index.ts'
import { roomConfig } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { Wallpaper } from '../appearance/Wallpaper.tsx'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { Replay } from '../replay/Replay.tsx'
import type { Team } from '../replay/team.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { navigate } from '../online/route.ts'
import { recordGame } from '../stats/playStyleRecord.ts'
import { useScrollToTop } from '../online/scroll.ts'
import { Board } from './Board.tsx'
import type { Squire } from './Board.tsx'
import { botAt } from './computer.ts'
import type { Bots } from './computer.ts'
import { fieldLabel } from './field.ts'
import { usePlayMode } from './playMode.ts'
import { PlayModeButton } from './PlayModeButton.tsx'
import { PlayerTools } from './PlayerTools.tsx'
import { Sides } from './Sides.tsx'
import type { SideOf } from './Sides.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { ToolActions } from './ToolActions.tsx'
import { afterTool, toolSaid, toolStatus } from './toolText.ts'
import { useTools } from './useTools.ts'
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
  | { type: 'play'; cell: BotMove }
  | { type: 'rematch'; shapes: Shapes; field: FieldSettings; helpers: Shapes; tools?: true }

/**
 * The game of a round, in which the other player starts every round. `helpers` are the shapes of
 * the sides that have a helper. With `tools` everybody has the eraser and the bomb.
 */
function newGame(
  round: number,
  shapes: Shapes,
  field: FieldSettings,
  helpers: Shapes,
  tools?: true,
): State {
  const config = roomConfig(round, shapes, field, tools)
  return { round, game: createGame(helpers.length > 0 ? { ...config, helpers } : config) }
}

function reducer(state: State, action: Action): State {
  if (action.type === 'rematch') {
    return newGame(state.round + 1, action.shapes, action.field, action.helpers, action.tools)
  }

  // The engine says whose seat is next, a side's leader or its helper, and the move carries it.
  const seat = mover(state.game)
  if (!seat) return state
  const result = applyMove(state.game, {
    player: seat.side,
    ...(seat.helper ? { helper: true as const } : {}),
    ...action.cell,
  })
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
 * A side's helper is a bot of its own on the side's shape, so whose seat it is comes from the engine.
 */
function describeAgainst(
  t: Text,
  bots: Bots,
  game: GameState,
): { player: string | null; helper: boolean; text: string; moved: string | null } {
  const { status } = game
  const leaderName = (side: string) => botAt(bots, side, false)?.name
  const last = game.moves.at(-1)
  const lastBy = last && botAt(bots, last.player, last.helper === true)?.name
  const moved =
    last && lastBy !== undefined
      ? t('computer.moved', { name: lastBy, row: last.y + 1, column: last.x + 1 })
      : null
  switch (status.kind) {
    case 'won': {
      const winner = leaderName(status.winner)
      return {
        player: status.winner,
        helper: false,
        text: winner === undefined ? t('status.youWon') : t('computer.won', { name: winner }),
        moved,
      }
    }
    case 'draw':
      return { player: null, helper: false, text: t('status.draw'), moved }
    case 'playing': {
      const seat = mover(game)
      const helper = seat?.helper === true
      const thinking = botAt(bots, status.next, helper)?.name
      const text =
        thinking === undefined
          ? t(game.moveCount === 0 ? 'status.youStart' : 'status.yourTurn')
          : t('computer.thinking', { name: thinking })
      return { player: status.next, helper, text, moved }
    }
  }
}

/** The sides of a game with helpers, for the groups above the field; none when nobody has a helper. */
function sidesOf(t: Text, bots: Bots | undefined, shapes: Shapes, lives: ReactNode): SideOf[] {
  if (!bots?.players.some(({ helper }) => helper === true)) return []
  return shapes.map((shape, index) => {
    const leader = botAt(bots, shape, false)
    const helper = botAt(bots, shape, true)
    return {
      shape,
      // The first shape is the attacker's: the person at the screen, whose lives these are.
      leader: leader
        ? { name: leader.name, label: leader.detail ?? leader.label }
        : { name: t('computer.you'), extra: index === 0 ? lives : undefined },
      helper: helper ? { name: helper.name, label: helper.detail ?? helper.label } : undefined,
    }
  })
}

/** The sides for the replay of a battle with helpers: as in the battle, without the lives. */
function teamOf(t: Text, bots: Bots | undefined, shapes: Shapes): Team {
  const sides = sidesOf(t, bots, shapes, undefined)
  return {
    sides,
    // The first shape is the attacker's: the person at the screen, when no bot leads that side.
    you: botAt(bots, shapes[0] ?? '', false) ? undefined : shapes[0],
    leaderNames: new Map(sides.map(({ shape, leader }) => [shape, leader.name])),
  }
}

/** The helper of a side, for the words of its marks on the board. */
function squireOf(bots: Bots | undefined, side: string): Squire | undefined {
  const helper = botAt(bots, side, true)
  if (!helper) return undefined
  const leader = botAt(bots, side, false)
  return { name: helper.name, leader: leader ? leader.name : null }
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
  /** Set when the game is played with the eraser and the bomb. */
  tools?: true
  /** Set when the other shapes are played by bots. */
  bots?: Bots
  /** Set when the game is a battle of a world: there is no rematch or going back to the choices. */
  battle?: BattleOptions
  /** The shape of the person whose game this device keeps for their play style, if anybody's. */
  recordAs?: ShapeId
  onChooseAgain: () => void
}

/**
 * A game on this screen alone, from the first move to the next round: between people who share the
 * screen, or against bots. The engine runs here; nothing is sent or kept anywhere.
 */
export function LocalPlay({
  shapes,
  field,
  tools,
  bots,
  battle,
  recordAs,
  onChooseAgain,
}: LocalPlayProps) {
  // The sides that have a helper: the shapes of the helpers among the bots.
  const helpers = shapes.filter((shape) => botAt(bots, shape, true) !== undefined)
  const [{ game }, dispatch] = useReducer(reducer, undefined, () =>
    newGame(0, shapes, field, helpers, tools),
  )
  // The replay, from its start or from its summary ("Bekijk samenvatting").
  const [replaying, setReplaying] = useState<false | 'replay' | 'summary'>(false)
  // The board and its replay are two views of the screen, each starting at the top.
  useScrollToTop(replaying ? 'replay' : 'board')
  const t = useText()
  const names = usePlayerNames()
  const { player, helper, text, moved } = bots
    ? describeAgainst(t, bots, game)
    : { ...describe(t, names, game), helper: false, moved: null }
  const { status } = game
  const seat = mover(game)
  const botTurn = seat !== null && botAt(bots, seat.side, seat.helper) !== undefined
  const sides = sidesOf(t, bots, shapes, battle?.lives)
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
  // The device keeps a finished game of its player, to tell how they play; the same game only once.
  const keep = useEffectEvent(() => {
    if (recordAs !== undefined)
      recordGame({ config: game.config, moves: game.moves, seat: recordAs })
  })
  useEffect(() => {
    if (over) keep()
  }, [over, game])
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
  // The eraser and the bomb are used by the person to move; a bot's turn is its own.
  const held = useTools(game, over || botTurn ? null : (seat?.side ?? null), (cell) => {
    dispatch({ type: 'play', cell })
  })
  const shapeNames = useShapeNames()
  const toolNames = {
    shapes: shapeNames,
    nameOf: (side: PlayerId) => rowName(shapeOf(side)),
    ...(bots ? { you: shapes.find((shape) => botAt(bots, shape, false) === undefined) } : {}),
  }
  const after =
    game.config.tools && player !== null
      ? afterTool(
          t,
          game,
          !bots ? 'turn' : botTurn ? 'thinking' : 'yours',
          rowName(shapeOf(player)),
        )
      : null
  const toolTurn = game.config.tools ? toolSaid(t, game, toolNames) : null
  const line = toolStatus(t, toolNames, held) ?? after ?? text
  const spoken = toolTurn ?? moved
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
        {...(sides.length > 0 ? { team: teamOf(t, bots, shapes) } : {})}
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
      data-sides={sides.length > 0 || undefined}
      data-tools={game.config.tools}
    >
      {modeOn && <Wallpaper />}
      <div className="game-info">
        {battle && <h2 className="battle-title">{battle.title}</h2>}
        {sides.length > 0 && <Sides sides={sides} turn={player} />}
        {game.config.tools && (
          <PlayerTools
            game={game}
            players={shapes.map((shape) => ({ id: shape, name: rowName(shape) }))}
            use={held}
          />
        )}
        {modeOn && sides.length === 0 && !game.config.tools && (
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
          {player !== null && (
            <ShapeIcon shape={shapeOf(player)} size={32} decorative helper={helper} />
          )}
          <span>
            {spoken !== null && held.held === null && <span className="sr-only">{spoken} </span>}
            {line}
          </span>
        </p>
        <p className="field-label">{fieldLabel(t, field)}</p>
        {sides.length === 0 &&
          bots?.players.map(({ shape, label }) => (
            <p key={shape} className="field-label">
              {label}
            </p>
          ))}
        {battle && sides.length === 0 && (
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
        aim={held.board}
        squire={(side) => squireOf(bots, side)}
        onPlay={(cell) => {
          dispatch({ type: 'play', cell })
        }}
      />
      {game.config.tools && !over && <ToolActions tools={held} />}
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
              dispatch({ type: 'rematch', shapes, field, helpers, ...(tools ? { tools } : {}) })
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
          {!game.config.tools && (
            <button
              type="button"
              className="rematch rematch-quiet"
              onClick={() => {
                openReplay('summary')
              }}
            >
              {t('summary.show')}
            </button>
          )}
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
