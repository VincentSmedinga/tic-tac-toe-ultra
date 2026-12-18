import { TOOLS, toolsLeft } from '../../shared/game/index.ts'
import type { GameState, PlayerId } from '../../shared/game/index.ts'
import { useText } from '../i18n/store.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { shapeOf } from './players.ts'
import { ToolIcon } from './ToolIcon.tsx'
import './PlayerTools.css'

/** A player of the game as their card names them. */
export interface CardPlayer {
  readonly id: PlayerId
  readonly name: string
  /** Set on the card of the player who reads this, in a room. */
  readonly you?: boolean
}

/** From this many players on the cards are a small strip, with one bigger card for who is to play. */
const STRIP_FROM = 5

/**
 * The cards of a game with the eraser and the bomb (docs/plan.md, Bom en gum): one per player,
 * with what they still have, which everybody sees. Up to four stand in two columns; five and more
 * are a strip of four in a row, with a card of its own below for the player to move.
 */
export function PlayerTools({
  game,
  players,
}: {
  game: GameState
  players: readonly CardPlayer[]
}) {
  const t = useText()
  const turn = game.status.kind === 'playing' ? game.status.next : null
  const strip = players.length >= STRIP_FROM
  const toMove = players.find(({ id }) => id === turn)
  // Once the game is over nobody is to play; the card keeps its room, so the board stays put.
  const shown = toMove ?? players[0]
  return (
    <div className="player-tools">
      <ul
        className="tool-cards"
        data-size={strip ? 'small' : 'columns'}
        aria-label={t('tools.players')}
      >
        {players.map((player) => (
          <Card key={player.id} game={game} player={player} turn={player.id === turn} />
        ))}
      </ul>
      {strip && shown && (
        <ul
          className="tool-cards"
          data-size="turn"
          data-idle={toMove === undefined || undefined}
          aria-label={t('tools.toPlay')}
        >
          <Card game={game} player={shown} turn={toMove !== undefined} />
        </ul>
      )}
    </div>
  )
}

function Card({ game, player, turn }: { game: GameState; player: CardPlayer; turn: boolean }) {
  const t = useText()
  const left = toolsLeft(game, player.id)
  return (
    <li
      className="tool-card"
      aria-current={turn ? 'true' : undefined}
      data-you={player.you === true || undefined}
    >
      <span className="tool-card-player">
        <ShapeIcon shape={shapeOf(player.id)} size={24} decorative />
        <span className="tool-card-name">{player.name}</span>
      </span>
      <span className="tool-card-tools">
        {TOOLS.map((tool) => {
          const used = !left.includes(tool)
          return (
            <span
              key={tool}
              className="tool-slot"
              role="img"
              aria-label={t(used ? `tools.${tool}Used` : `tools.${tool}`)}
            >
              <ToolIcon tool={tool} used={used} />
            </span>
          )
        })}
      </span>
    </li>
  )
}
