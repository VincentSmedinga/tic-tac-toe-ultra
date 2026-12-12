import { useEffect, useRef, useState } from 'react'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { BotLevel } from '../../shared/game/index.ts'
import { useText } from '../i18n/store.ts'
import { LEVEL_NAMES } from '../play/computer.ts'
import { countryName } from './countryNames.ts'
import './Squire.css'

interface SquireSheetProps {
  /** The country you are about to attack. */
  country: CountryCode
  /** Your squires, the strongest first. */
  squires: readonly CountryCode[]
  /** Who goes with you now. */
  current: CountryCode | null
  /** Your other countries that can be named a squire. */
  others: readonly CountryCode[]
  levelOf: (code: CountryCode) => BotLevel
  onChoose: (helper: CountryCode | null) => void
  onClose: () => void
  /** Names a country a squire; false when the world didn't, or couldn't be reached. */
  onName?: ((code: CountryCode) => Promise<boolean>) | undefined
}

/** How the arrow keys move through the radio group. */
const STEPS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
}

/**
 * "Wissel": a sheet over the map with who can go with you, your strongest squire first and "Niemand"
 * last, and under them your other countries with "Maak schildknaap" (issue #200). The arrows move
 * through the radio group, Enter, Space or a tap chooses, and the screen closes it with Escape.
 */
export function SquireSheet({
  country,
  squires,
  current,
  others,
  levelOf,
  onChoose,
  onClose,
  onName,
}: SquireSheetProps) {
  const t = useText()
  const options: readonly (CountryCode | null)[] = [...squires, null]
  // What is checked: it follows the focus, and is the choice only once it is pressed.
  const [picked, setPicked] = useState(current)
  const checked = options.includes(picked) ? picked : (options[0] ?? null)
  const [naming, setNaming] = useState<{ code: CountryCode; failed: boolean } | null>(null)
  const radios = useRef(new Map<CountryCode | null, HTMLButtonElement>())
  // The country just named, which takes the focus once it is in the group.
  const named = useRef<CountryCode | null>(null)

  useEffect(() => {
    radios.current.get(current)?.focus({ preventScroll: true })
    // Only when the sheet opens: what is chosen later doesn't move the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const move = (event: React.KeyboardEvent, from: number) => {
    const step = STEPS[event.key]
    if (step === undefined) return
    event.preventDefault()
    const next = options[(from + step + options.length) % options.length] ?? null
    radios.current.get(next)?.focus()
  }

  const name = async (code: CountryCode) => {
    if (!onName || (naming && !naming.failed)) return
    setNaming({ code, failed: false })
    named.current = code
    if (await onName(code)) {
      setNaming(null)
    } else {
      named.current = null
      setNaming({ code, failed: true })
    }
  }

  return (
    <div
      className="world-sheet world-squire-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-squire-title"
    >
      <div className="world-sheet-head">
        <h2 id="world-squire-title">{t('world.squire.sheet.title')}</h2>
        <button type="button" className="button world-sheet-close" onClick={onClose}>
          {t('world.squire.sheet.close')}
        </button>
      </div>
      <p className="world-sheet-intro">
        {t('world.squire.sheet.intro', { country: countryName(t, country) })}
      </p>

      <div className="world-squire-options" role="radiogroup" aria-labelledby="world-squire-title">
        {options.map((code, index) => (
          <button
            key={code ?? 'nobody'}
            type="button"
            role="radio"
            aria-checked={checked === code}
            tabIndex={checked === code ? 0 : -1}
            className="world-squire-option"
            ref={(element) => {
              if (!element) return
              radios.current.set(code, element)
              if (code !== null && named.current === code) {
                named.current = null
                element.focus()
              }
              return () => {
                radios.current.delete(code)
              }
            }}
            onFocus={() => {
              setPicked(code)
            }}
            onKeyDown={(event) => {
              move(event, index)
            }}
            onClick={() => {
              onChoose(code)
            }}
          >
            <span className="world-squire-mark" aria-hidden="true" />
            <span className="world-squire-option-text">
              <span className="world-row-name">
                {code === null ? t('world.squire.nobody') : countryName(t, code)}
              </span>
              <span className="world-row-level">
                {code === null ? t('world.squire.nobody.hint') : t(LEVEL_NAMES[levelOf(code)])}
              </span>
            </span>
          </button>
        ))}
      </div>

      {onName && others.length > 0 && (
        <>
          <h3 className="world-sheet-sub">{t('world.squire.others')}</h3>
          <ul className="world-rows">
            {others.map((code) => {
              const failed = naming?.code === code && naming.failed
              return (
                <li key={code} className="world-row">
                  <span className="world-row-text">
                    <span className="world-row-name">{countryName(t, code)}</span>
                    <span className="world-row-level">{t(LEVEL_NAMES[levelOf(code)])}</span>
                    {failed && (
                      <span className="world-squire-refused" role="alert">
                        {t('world.squire.failed')}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="button world-squire-make"
                    aria-label={
                      failed
                        ? undefined
                        : t('world.squire.makeNamed', { country: countryName(t, code) })
                    }
                    aria-disabled={(naming !== null && !naming.failed) || undefined}
                    onClick={() => void name(code)}
                  >
                    {t(failed ? 'world.squire.retry' : 'world.squire.make')}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
