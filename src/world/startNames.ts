import type { StartDifficulty } from '../../shared/world/start.ts'
import type { PlainKey } from '../i18n/types.ts'

/** "Makkelijke start": what the screens call how hard a country is to begin in. */
export const START_NAMES = {
  easy: 'world.start.easy',
  medium: 'world.start.medium',
  hard: 'world.start.hard',
} as const satisfies Record<StartDifficulty, PlainKey>
