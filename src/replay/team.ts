import type { Bot, GameConfig, PlayerId } from '../../shared/game/index.ts'
import type { Text } from '../i18n/types.ts'
import type { Squire } from '../play/Board.tsx'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import { keptNames, shapeOf } from '../play/players.ts'
import type { KeptPlayer, PlayerNames } from '../play/players.ts'
import type { SideOf } from '../play/Sides.tsx'
import { countryName } from '../world/countryNames.ts'

/**
 * The two sides of a game with helpers (schildknapen), as a replay calls them: in the groups above
 * the field, in the words of each move and in the names of the cells. A game without helpers has
 * none. See docs/architecture/replay-and-games.md, Battles with squires.
 */
export interface Team {
  /** One side for each player of the game, each with its shape, its leader and its helper. */
  readonly sides: readonly SideOf[]
  /** The side of the person at the screen, whom the sides call "Jij", when that is known. */
  readonly you?: PlayerId | undefined
  /**
   * What the words of a move call a side's leader, next to the shape. A person who typed no name
   * has none: the shape says who.
   */
  readonly leaderNames: ReadonlyMap<PlayerId, string>
}

export function sideOf(team: Team, player: PlayerId): SideOf | undefined {
  return team.sides.find(({ shape }) => shape === shapeOf(player))
}

/** The helper of a side, for the words of its marks on the board. */
export function squireOf(team: Team, player: PlayerId): Squire | undefined {
  const side = sideOf(team, player)
  if (!side?.helper) return undefined
  const leader = team.leaderNames.get(player) ?? side.leader.name
  return { name: side.helper.name, leader: player === team.you ? null : leader }
}

/** The sides of a kept game, from who sat at it; none when nobody had a helper. */
export function keptTeam(
  t: Text,
  config: GameConfig,
  players: readonly KeptPlayer[],
  labelOf: PlayerNames['labelOf'],
): Team | undefined {
  if (!config.helpers?.length) return undefined
  const names = keptNames(t, players)
  const how = ({ level, character }: Bot) =>
    t('world.battle.how', {
      level: t(LEVEL_NAMES[level]),
      character: t(CHARACTER_NAMES[character]),
    })
  const sides = config.players.map((id): SideOf => {
    const player = players.find((other) => other.id === id)
    const helper = player?.helper
    return {
      shape: shapeOf(id),
      // The group has the shape's picture, so a typed name needs no "(kruis)" here.
      leader: { name: names.get(id) ?? labelOf(id), label: player?.ai && how(player.ai) },
      helper: helper && { name: countryName(t, helper.country), label: how(helper.ai) },
    }
  })
  return { sides, leaderNames: names }
}
