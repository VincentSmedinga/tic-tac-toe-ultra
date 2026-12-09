import { START_LIVES } from '../../shared/world/rules.ts'
import { useText } from '../i18n/store.ts'

/** A heart, drawn as a solid shape: the shapes of the game are lines, so a life can't be confused with one. */
const HEART =
  'M12 21s-8.5-5.2-8.5-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 2.8C20.5 15.8 12 21 12 21Z'

interface HeartsProps {
  /** How many lives are left. */
  left: number
  total?: number
}

/** Your lives: a solid heart for each one left and an outline for each one lost. */
export function Hearts({ left, total = START_LIVES }: HeartsProps) {
  const t = useText()
  return (
    <span className="world-hearts" role="img" aria-label={t('world.lives', { left, total })}>
      {Array.from({ length: total }, (_, index) => (
        <svg key={index} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d={HEART}
            data-lost={index >= left ? '' : undefined}
            fill={index < left ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  )
}
