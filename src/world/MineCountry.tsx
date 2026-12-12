import { useEffect, useId, useRef } from 'react'
import { useText } from '../i18n/store.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { countryName } from './countryNames.ts'
import type { Naming } from './useNaming.ts'

interface MineCountryProps {
  code: CountryCode
  /** What Lijst says about squires for it. */
  note: string | null | undefined
  /** It can be named a squire. */
  canName: boolean
  naming: Naming | undefined
  onName: (country: CountryCode) => void
}

/**
 * One of your countries in Lijst, with the button that names it a squire: the way there for the
 * keyboard and a screen reader, which can't reach the card of your own country on the map.
 */
export function MineCountry({ code, note, canName, naming, onName }: MineCountryProps) {
  const t = useText()
  const name = useId()
  const done = naming === 'done'
  const offer = canName && !done

  // Naming takes the button away, and with it the focus: it stays on the country.
  const item = useRef<HTMLLIElement>(null)
  const hadFocus = useRef(false)
  useEffect(() => {
    if (offer || !hadFocus.current) return
    hadFocus.current = false
    item.current?.focus({ preventScroll: true })
  }, [offer])

  // The world may not have said it yet.
  const says = note ?? (done ? t('world.squire.rowYours') : null)

  return (
    <li className="world-row" ref={item} tabIndex={-1}>
      <span className="world-row-text">
        <span className="world-row-name" id={name}>
          {countryName(t, code)}
        </span>
        {says && <span className="world-row-level">{says}</span>}
        {offer && naming === 'failed' && (
          <span className="world-row-level" role="alert">
            {t('world.squire.failed')}
          </span>
        )}
      </span>
      {offer && (
        <button
          type="button"
          className="button world-row-button"
          aria-describedby={name}
          aria-disabled={naming === 'busy' || undefined}
          onClick={() => {
            hadFocus.current = true
            onName(code)
          }}
        >
          {naming === 'failed' ? t('world.retry') : t('world.squire.make')}
        </button>
      )}
    </li>
  )
}
