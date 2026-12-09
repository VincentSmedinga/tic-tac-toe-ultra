import type { Owner } from './archive-store.ts'
import type { WorldSummary } from '../shared/world-protocol.ts'
import type { Finished } from './room-logic.ts'

/** A finished game that is waiting to be kept, with the moment it ended and the tries so far. */
export interface Pending {
  id: string
  finishedAt: number
  /**
   * A game queued before bots holds its owners as plain tokens, in the order of the players; the
   * archive still takes those.
   */
  game: Omit<Finished, 'owners'> & { owners: (Owner | string)[] }
  attempts: number
}

/** After this many failed tries a game is given up on, so one that can never be kept doesn't loop. */
export const MAX_ATTEMPTS = 20

/** What the queue needs from the room that owns it. */
export interface QueueHost {
  /** The games waiting, as kept in the room's storage. */
  read(): Pending[]
  write(pending: Pending[]): void
  /** Keeps one game in the archive; rejects when that fails. Keeping the same id twice is harmless. */
  save(entry: Pending): Promise<void>
  /** The game is in the archive now. */
  saved(id: string): void
}

/**
 * The games a room has handed over but the archive hasn't confirmed yet. They sit in the room's
 * storage until the archive says it has them, so a failed call, a sleeping room or a rematch doesn't
 * lose a game: it is tried again (see `Room.alarm`) with the same id, which is what the players
 * were told. Without Cloudflare around it, so it is tested with a fake host.
 */
export class ArchiveQueue {
  private readonly host: QueueHost
  private running: Promise<void> | undefined

  constructor(host: QueueHost) {
    this.host = host
  }

  add(id: string, game: Finished, finishedAt: number): void {
    this.host.write([...this.host.read(), { id, finishedAt, game, attempts: 0 }])
  }

  /** How many games are still waiting. */
  size(): number {
    return this.host.read().length
  }

  /** Tries once to keep every waiting game; one run at a time, a second call joins the one that runs. */
  flush(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  private async run(): Promise<void> {
    // Games added while this runs are picked up too; one that failed waits for the next run.
    const tried = new Set<string>()
    for (;;) {
      const entry = this.host.read().find((candidate) => !tried.has(candidate.id))
      if (!entry) return
      tried.add(entry.id)
      try {
        await this.host.save(entry)
      } catch (error) {
        this.failed(entry.id, error)
        continue
      }
      this.remove(entry.id)
      this.host.saved(entry.id)
    }
  }

  private remove(id: string): void {
    this.host.write(this.host.read().filter((entry) => entry.id !== id))
  }

  private failed(id: string, error: unknown): void {
    const pending = this.host.read()
    const entry = pending.find((candidate) => candidate.id === id)
    if (!entry) return
    if (entry.attempts + 1 >= MAX_ATTEMPTS) {
      console.error(`Giving up on keeping game ${id}`, error)
      this.remove(id)
      return
    }
    this.host.write(
      pending.map((candidate) =>
        candidate.id === id ? { ...candidate, attempts: candidate.attempts + 1 } : candidate,
      ),
    )
  }
}

/** The summary of a world that is waiting to be kept, with who plays in it and the tries so far. */
export interface PendingSummary {
  summary: WorldSummary
  /** When the world last changed, in milliseconds since 1970. */
  changedAt: number
  /** The SHA-256 of each player's token with the player it is. */
  owners: Owner[]
  attempts: number
  /** Tells this summary from the one that takes its place while it is being kept. */
  turn: number
}

/** What the queue of summaries needs from the world that owns it. */
export interface SummaryHost {
  /** The summary waiting, as kept in the world's storage; null when none waits. */
  read(): PendingSummary | null
  write(pending: PendingSummary | null): void
  /** Keeps the summary in the archive; rejects when that fails. Keeping it twice is harmless. */
  save(entry: PendingSummary): Promise<void>
}

/**
 * The summary a world has handed over but the archive hasn't confirmed yet. Only the newest one
 * matters, so a new summary takes the place of one still waiting. It sits in the world's storage
 * until the archive has it, and is tried again (see `World.alarm`) when that fails, as a room's
 * games are. Without Cloudflare around it, so it is tested with a fake host.
 */
export class SummaryQueue {
  private readonly host: SummaryHost
  private running: Promise<void> | undefined

  constructor(host: SummaryHost) {
    this.host = host
  }

  /** Hands a summary over, in place of one that still waits. */
  put(summary: WorldSummary, changedAt: number, owners: Owner[]): void {
    const turn = (this.host.read()?.turn ?? 0) + 1
    this.host.write({ summary, changedAt, owners, attempts: 0, turn })
  }

  /** Whether a summary is still waiting. */
  waiting(): boolean {
    return this.host.read() !== null
  }

  /** Tries once to keep the waiting summary; one run at a time, a second call joins the one that runs. */
  flush(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  private async run(): Promise<void> {
    // A summary handed over while this runs is kept too; one that failed waits for the next run.
    let tried: number | undefined
    for (;;) {
      const entry = this.host.read()
      if (entry === null || entry.turn === tried) return
      tried = entry.turn
      try {
        await this.host.save(entry)
      } catch (error) {
        this.failed(entry.turn, error)
        continue
      }
      // A newer one that came meanwhile stays, and is kept by the next round of this loop.
      if (this.host.read()?.turn === entry.turn) this.host.write(null)
    }
  }

  private failed(turn: number, error: unknown): void {
    const entry = this.host.read()
    if (entry?.turn !== turn) return
    if (entry.attempts + 1 >= MAX_ATTEMPTS) {
      // The next change of the world hands a new summary over.
      console.error(`Giving up on keeping the summary of world ${entry.summary.id}`, error)
      this.host.write(null)
      return
    }
    this.host.write({ ...entry, attempts: entry.attempts + 1 })
  }
}
