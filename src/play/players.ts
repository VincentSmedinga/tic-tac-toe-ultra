import type { Bot, PlayerId } from '../../shared/game/index.ts'
import { shapeOfPlayer } from '../../shared/shapes.ts'
import { useText } from '../i18n/store.ts'
import type { Text } from '../i18n/types.ts'
import { useShapeNames } from '../shapes/names.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { countryName } from '../world/countryNames.ts'

/**
 * The shape of a player. A player of the game is its shape, so the id is the shape's id; only a
 * game that was kept before the shapes could be chosen has the players X and O.
 */
export function shapeOf(player: PlayerId): ShapeId {
  const shape = shapeOfPlayer(player)
  if (shape) return shape
  throw new RangeError(`unknown player ${player}`)
}

/** What a player is called, in the language of the page. */
export interface PlayerNames {
  /** The name of a player's shape, with a capital: "Kruis". */
  nameOf: (player: PlayerId) => string
  /** What to call a player: the name they typed with their shape, or just the shape ("Anna (kruis)"). */
  labelOf: (player: PlayerId, typed?: string) => string
}

export function usePlayerNames(): PlayerNames {
  const t = useText()
  const shapes = useShapeNames()
  const nameOf = (player: PlayerId) => shapes.title(shapeOf(player))
  return {
    nameOf,
    labelOf: (player, typed) =>
      typed === undefined
        ? nameOf(player)
        : t('player.withShape', { name: typed, shape: shapes.name(shapeOf(player)) }),
  }
}

/** A player as a kept game has it: a person, with the name they typed if any, or a bot. */
export interface KeptPlayer {
  id: string
  name?: string | undefined
  ai?: Bot | undefined
  /** The country a bot played for, in a battle of a world. */
  country?: string | undefined
  /** The squire that helped this side of a battle of a world: its country and its bot. */
  helper?: { country: string; ai: Bot } | undefined
}

/**
 * What to call each player of a kept game next to its shape: the name a person typed, and for a bot
 * "Bot", or "Bot 1", "Bot 2" … in the order of the players when the game had more than one. The bot
 * of a battle of a world is called by its country ("Frankrijk"). A bot is never called by a typed
 * name. A person who typed nothing has none: the shape is the name.
 */
export function keptNames(t: Text, players: readonly KeptPlayer[]): Map<PlayerId, string> {
  const bots = players.filter(({ ai, country }) => ai !== undefined && country === undefined)
  const names = new Map<PlayerId, string>()
  for (const { id, name, ai, country } of players) {
    if (ai !== undefined && country !== undefined) {
      names.set(id, countryName(t, country))
    } else if (ai !== undefined) {
      const number = bots.findIndex((bot) => bot.id === id) + 1
      names.set(id, bots.length === 1 ? t('player.bot') : t('player.botNumbered', { number }))
    } else if (name !== undefined) {
      names.set(id, name)
    }
  }
  return names
}
