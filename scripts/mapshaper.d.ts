/** The one function of mapshaper that `world-map.ts` uses; the package has no types of its own. */
declare module 'mapshaper' {
  /**
   * Runs mapshaper's commands on files given in memory, and gives the files that `-o` writes,
   * by name.
   */
  export function applyCommands(
    commands: string,
    input: Record<string, unknown>,
  ): Promise<Record<string, string | Uint8Array>>
}
