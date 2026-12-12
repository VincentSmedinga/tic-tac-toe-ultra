import { useEffect, useRef } from 'react'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { countryName } from './countryNames.ts'
import type { Naming } from './useNaming.ts'
import './Squires.css'

interface SquireCardProps {
  code: CountryCode
  /**
   * Whose squire this country is, if anybody's: yours, or the leader's name (a country or a player).
   */
  of?: { readonly kind: 'mine' } | { readonly kind: 'theirs'; readonly leader: string } | undefined
  /** The squires this bot country has. */
  has: readonly CountryCode[]
  /** It is yours and can be named one. */
  canName: boolean
  naming?: Naming | undefined
  onName?: ((country: CountryCode) => void) | undefined
}

/**
 * What the card of a country says about squires: whose it is, which it has, and for one of yours
 * the button that names it. Nothing for a country that has nothing to do with them.
 */
export function SquireCard({ code, of, has, canName, naming, onName }: SquireCardProps) {
  const t = useText()
  const format = useFormat()
  const country = countryName(t, code)
  // Named, and the world may not have said so yet.
  const mine = of?.kind === 'mine' || (canName && naming === 'done')
  const offer = canName && !mine && onName !== undefined

  // Naming takes the button away, and with it the focus: it goes to the card's close button.
  const box = useRef<HTMLDivElement>(null)
  const hadFocus = useRef(false)
  useEffect(() => {
    if (!mine || !hadFocus.current) return
    hadFocus.current = false
    box.current
      ?.closest('.world-card')
      ?.querySelector<HTMLButtonElement>('.world-card-close')
      ?.focus({ preventScroll: true })
  }, [mine])

  if (!mine && !offer && of === undefined && has.length === 0) return null
  const names = format.list(has.map((each) => countryName(t, each)))

  return (
    <div className="world-squire-card" ref={box}>
      {mine && <p>{t('world.squire.yours', { country })}</p>}
      {of?.kind === 'theirs' && <p>{t('world.squire.of', { country, leader: of.leader })}</p>}
      {has.length > 0 && <p>{t('world.squire.has', { country, names, count: has.length })}</p>}
      {has.length > 1 && <p>{names}</p>}
      {offer && (
        <>
          {naming === 'failed' && <p role="alert">{t('world.squire.failed')}</p>}
          <button
            type="button"
            className="button world-card-action"
            aria-disabled={naming === 'busy' || undefined}
            onClick={() => {
              hadFocus.current = true
              onName(code)
            }}
          >
            {naming === 'failed' ? t('world.retry') : t('world.squire.make')}
          </button>
        </>
      )}
    </div>
  )
}
