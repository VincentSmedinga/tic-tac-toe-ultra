import { useId } from 'react'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { BotLevel } from '../../shared/game/index.ts'
import { useText } from '../i18n/store.ts'
import { LEVEL_NAMES } from '../play/computer.ts'
import { countryName } from './countryNames.ts'
import './SquireChoice.css'

/** What your side of an attack looks like. */
export type SquireSide =
  /** The country is a player's: squires don't play. */
  | { readonly kind: 'duel' }
  /** You have no squire. */
  | { readonly kind: 'none' }
  /** You have squires: this one goes with you, or nobody. */
  | {
      readonly kind: 'choice'
      readonly helper: { readonly country: CountryCode; readonly level: BotLevel } | null
    }

interface SquireRowProps {
  side: SquireSide
  /** Who helps the defender, and for whom; none when the defender plays alone. */
  defence?: { readonly helper: CountryCode; readonly leader: CountryCode } | undefined
  /** The world refused the squire of the last attack. */
  refused?: boolean
  /** "Wissel": choose another. */
  onChange: () => void
  changeRef?: React.RefObject<HTMLButtonElement | null>
}

/**
 * What the card of a country you can attack says above its button (issue #200): who helps the
 * defender, and who goes with you, with "Wissel" to choose another.
 */
export function SquireRow({ side, defence, refused = false, onChange, changeRef }: SquireRowProps) {
  const t = useText()
  const text = useId()
  return (
    <div className="world-choice">
      {refused && (
        <p className="world-choice-refused" role="alert">
          {t('world.squire.refused')}
        </p>
      )}
      {defence && (
        <p>
          {t('world.squire.helps', {
            helper: countryName(t, defence.helper),
            leader: countryName(t, defence.leader),
          })}
        </p>
      )}
      {side.kind === 'duel' && <p>{t('world.squire.duel')}</p>}
      {side.kind === 'none' && <p>{t('world.squire.none')}</p>}
      {side.kind === 'choice' && (
        <div className="world-choice-row">
          <p id={text} className="world-choice-text">
            <span>{t(side.helper ? 'world.squire.with' : 'world.squire.alone')}</span>
            {side.helper && (
              <strong>
                {t('world.squire.who', {
                  country: countryName(t, side.helper.country),
                  level: t(LEVEL_NAMES[side.helper.level]),
                })}
              </strong>
            )}
          </p>
          <button
            type="button"
            ref={changeRef}
            className="button world-choice-change"
            aria-haspopup="dialog"
            aria-describedby={text}
            onClick={onChange}
          >
            {t('world.squire.change')}
          </button>
        </div>
      )}
    </div>
  )
}
