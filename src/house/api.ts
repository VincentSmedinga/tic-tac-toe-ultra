import { z } from 'zod'
import { houseCodeSchema, houseGamesSchema } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'

/**
 * The HTTP side of the houses: making one, asking whether one exists, and the games played in its
 * rooms.
 */
export interface HouseApi {
  createHouse: () => Promise<string>
  houseExists: (code: string) => Promise<boolean>
  /** The newest games played in the rooms of this house, newest first. */
  houseGames: (code: string) => Promise<GameSummary[]>
}

const createdSchema = z.object({ code: houseCodeSchema })
const existsSchema = z.object({ exists: z.boolean() })

export const houseApi: HouseApi = {
  async createHouse() {
    const response = await fetch('/api/houses', { method: 'POST' })
    if (!response.ok) throw new Error(`Making a house failed with ${response.status.toString()}`)
    return createdSchema.parse(await response.json()).code
  },

  async houseExists(code) {
    const response = await fetch(`/api/houses/${code}`)
    if (!response.ok)
      throw new Error(`Asking for a house failed with ${response.status.toString()}`)
    return existsSchema.parse(await response.json()).exists
  },

  async houseGames(code) {
    const response = await fetch(`/api/houses/${code}/games`)
    if (!response.ok)
      throw new Error(`Asking for the games of a house failed with ${response.status.toString()}`)
    return houseGamesSchema.parse(await response.json()).games
  },
}
