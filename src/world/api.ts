import { z } from 'zod'
import type { Move } from '../../shared/game/index.ts'
import {
  attackAnswerSchema,
  battleAnswerSchema,
  worldErrorSchema,
  worldViewSchema,
} from '../../shared/world-protocol.ts'
import type {
  AttackAnswer,
  BattleAnswer,
  NewWorld,
  WorldErrorCode,
  WorldView,
} from '../../shared/world-protocol.ts'
import { worldIdSchema } from '../../shared/world-protocol.ts'

/** Why asking a world failed: its own code, or `network` when no answer came that the app can read. */
export type WorldFailure = WorldErrorCode | 'network'

export type WorldResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: WorldFailure }

/** The HTTP side of a world (`/api/worlds`, docs/architecture/server.md, Worlds). */
export interface WorldApi {
  /** Makes a world for this token and answers its id. */
  createWorld: (token: string, settings: NewWorld) => Promise<WorldResult<string>>
  /** A world as the token sees it; without a token as anybody with the id does. */
  getWorld: (id: string, token: string | null) => Promise<WorldResult<WorldView>>
  /**
   * Begins an attack on a country: the attack to play against a bot, or the challenge the player
   * who holds the country is sent. `helper` is the code of one of the player's squires, or `null`
   * for alone: the app always says which, since no field at all is an app from before squires and
   * gets a battle with no helper on either side.
   */
  attack: (
    id: string,
    token: string,
    country: string,
    helper: string | null,
  ) => Promise<WorldResult<AttackAnswer>>
  /**
   * Names one of the player's countries a squire of their own country; the world answers as it is
   * now. There is no way back.
   */
  nameSquire: (id: string, token: string, country: string) => Promise<WorldResult<WorldView>>
  /** Hands in the moves of an attack's battle; the world answers as it is now. */
  handIn: (
    id: string,
    token: string,
    attack: string,
    moves: readonly Move[],
  ) => Promise<WorldResult<BattleAnswer>>
}

const madeSchema = z.object({ id: worldIdSchema })
const refusedSchema = z.object({ error: worldErrorSchema })

/** Sends a request and reads what comes back with a schema; whatever goes wrong is a failure. */
async function ask<T>(
  path: string,
  init: RequestInit,
  token: string | null,
  read: (json: unknown) => T,
): Promise<WorldResult<T>> {
  try {
    const headers: Record<string, string> = {}
    // The token goes in a header, never in the address: addresses end up in histories and logs.
    if (token !== null) headers['X-Player-Token'] = token
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(path, { ...init, headers })
    const json: unknown = await response.json()
    if (response.ok) return { ok: true, value: read(json) }
    const refused = refusedSchema.safeParse(json)
    return { ok: false, error: refused.success ? refused.data.error : 'network' }
  } catch {
    return { ok: false, error: 'network' }
  }
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })

export const worldApi: WorldApi = {
  createWorld: (token, settings) =>
    ask('/api/worlds', post(settings), token, (json) => madeSchema.parse(json).id),

  getWorld: (id, token) =>
    ask(`/api/worlds/${encodeURIComponent(id)}`, {}, token, (json) => worldViewSchema.parse(json)),

  attack: (id, token, country, helper) =>
    ask(`/api/worlds/${encodeURIComponent(id)}/attacks`, post({ country, helper }), token, (json) =>
      attackAnswerSchema.parse(json),
    ),

  nameSquire: (id, token, country) =>
    ask(`/api/worlds/${encodeURIComponent(id)}/squires`, post({ country }), token, (json) =>
      worldViewSchema.parse(json),
    ),

  handIn: (id, token, attack, moves) =>
    ask(
      `/api/worlds/${encodeURIComponent(id)}/attacks/${encodeURIComponent(attack)}`,
      post({ moves }),
      token,
      (json) => battleAnswerSchema.parse(json),
    ),
}
