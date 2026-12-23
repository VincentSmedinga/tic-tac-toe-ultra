/**
 * What this device keeps to tell how its player plays: the config, the moves and which seat was
 * theirs of the last eight games that can be read (`countsForStyle`), newest first. It is kept in
 * localStorage with a fallback to memory, as `identity.ts` does, and never leaves the device: no
 * name, no token, and nothing of it is sent anywhere (`playStyleRecord.test.ts`).
 */
import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import type { BotCharacter, BotLevel } from '../../shared/game/index.ts'
import { countsForStyle, MAX_GAMES } from '../../shared/play-style.ts'
import type { RecordedGame } from '../../shared/play-style.ts'
import { configSchema, moveSchema } from '../../shared/protocol.ts'

const GAMES_KEY = 'tic-tac-toe-ultra.play-style'
const WHO_KEY = 'tic-tac-toe-ultra.play-style-who'

const gameSchema = z.object({
  config: configSchema,
  moves: z.array(moveSchema.pick({ player: true, x: true, y: true })),
  seat: z.string(),
})

const NONE: readonly RecordedGame[] = []
let memoryGames: readonly RecordedGame[] = NONE
let memoryWho: string | null = null
/** The bot the card asked for, on its way to "Tegen een bot"; kept in memory only. */
let wanted: { level: BotLevel; character: BotCharacter } | null = null
const listeners = new Set<() => void>()

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function changed(): void {
  for (const listener of listeners) listener()
}

/** What was stored, when it is something this app wrote; anything else counts as nothing. */
function parse(text: string | null): RecordedGame[] | null {
  if (text === null) return null
  try {
    const found = z.array(gameSchema).safeParse(JSON.parse(text))
    return found.success ? found.data.slice(0, MAX_GAMES) : null
  } catch {
    return null
  }
}

let cache: { text: string; games: readonly RecordedGame[] } | null = null

/** The kept games, newest first. The same array is given back until something changes. */
export function getRecordedGames(): readonly RecordedGame[] {
  const store = storage()
  if (store === null) return memoryGames
  let text: string | null
  try {
    text = store.getItem(GAMES_KEY)
  } catch {
    return memoryGames
  }
  if (text === null) return NONE
  if (cache?.text !== text) cache = { text, games: parse(text) ?? NONE }
  return cache.games
}

function save(games: readonly RecordedGame[]): void {
  memoryGames = games
  cache = null
  try {
    storage()?.setItem(GAMES_KEY, JSON.stringify(games))
  } catch {
    // Not kept, but it still counts for this visit.
  }
  changed()
}

/**
 * Keeps a finished game of this player when it can be read, and only the last eight. The same game
 * twice (a screen that drew again) is kept once.
 */
export function recordGame(game: RecordedGame): void {
  if (!countsForStyle(game)) return
  const kept = {
    config: game.config,
    moves: game.moves.map(({ player, x, y }) => ({ player, x, y })),
    seat: game.seat,
  }
  const current = getRecordedGames()
  const same = JSON.stringify(kept)
  if (current.some((old) => JSON.stringify(old) === same)) return
  save([kept, ...current].slice(0, MAX_GAMES))
}

/** "Wis mijn speelstijl": the games, and who this player was on one screen, are forgotten. */
export function clearRecordedGames(): void {
  memoryWho = null
  try {
    storage()?.removeItem(WHO_KEY)
  } catch {
    // Nothing to clear.
  }
  save([])
}

/** The games for a component: it reads them again when one was kept or the record was cleared. */
export function useRecordedGames(): readonly RecordedGame[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getRecordedGames,
    getRecordedGames,
  )
}

/** Nobody of the players on one screen is recorded. */
export const NOBODY = 'nobody'

/** Who the player was the last time on one screen: a shape, `NOBODY`, or null when never said. */
export function getWho(): string | null {
  try {
    return storage()?.getItem(WHO_KEY) ?? memoryWho
  } catch {
    return memoryWho
  }
}

export function setWho(who: string): void {
  memoryWho = who
  try {
    storage()?.setItem(WHO_KEY, who)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** "Speel tegen een bot als ik": the next screen against bots starts with this bot. */
export function wantBot(bot: { level: BotLevel; character: BotCharacter }): void {
  wanted = bot
}

/** The bot that was asked for, once. */
export function takeWantedBot(): { level: BotLevel; character: BotCharacter } | null {
  const bot = wanted
  wanted = null
  return bot
}
