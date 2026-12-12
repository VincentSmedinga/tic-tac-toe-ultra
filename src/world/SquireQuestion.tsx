import { useEffect, useRef, useState } from 'react'
import { useText } from '../i18n/store.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { countryName } from './countryNames.ts'
import type { Naming } from './useNaming.ts'
import './Squires.css'

interface SquireQuestionProps {
  /** The country that was just won. */
  country: CountryCode
  /** Your shape, in whose colour the squire will be drawn. */
  shape: ShapeId
  naming?: Naming | undefined
  onName: (country: CountryCode) => void
  /** "Nu niet", kept by the screen so that the question isn't asked again. */
  declined: boolean
  onDecline: () => void
  /** Called once it has been answered here and its buttons are gone. */
  onAnswered: () => void
}

/**
 * The question after a won battle: "Maak Tsjechië je schildknaap?". It is asked once; the card of
 * the country can do it later. Naming that failed says so and can be tried again, and naming that
 * worked says what the country is now.
 */
export function SquireQuestion({
  country,
  shape,
  naming,
  onName,
  declined,
  onDecline,
  onAnswered,
}: SquireQuestionProps) {
  const t = useText()
  const name = countryName(t, country)
  const done = naming === 'done'

  const [answered, setAnswered] = useState(false)
  useEffect(() => {
    if (answered && (done || declined)) onAnswered()
  }, [answered, done, declined, onAnswered])
  // Trying again replaces the button that was pressed: the focus goes to the new one.
  const retry = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (answered && naming === 'failed') retry.current?.focus({ preventScroll: true })
  }, [answered, naming])

  if (declined) return null
  const ask = () => {
    setAnswered(true)
    onName(country)
  }

  return (
    <div className="world-squire-question">
      {!done && (
        <>
          <h3>
            <span
              className="world-squire-swatch"
              aria-hidden="true"
              style={{ ['--own' as string]: `var(--shape-${shape})` }}
            />
            {t('world.squire.ask', { country: name })}
          </h3>
          <p>{t('world.squire.explain')}</p>
        </>
      )}
      {naming === 'failed' && <p role="alert">{t('world.squire.failed')}</p>}
      {/* There from the start, so that a screen reader hears what is put in it. */}
      <p role="status">{done ? t('world.squire.yours', { country: name }) : ''}</p>
      {!done && (
        <div className="game-actions">
          <button
            type="button"
            ref={retry}
            className="rematch"
            aria-disabled={naming === 'busy' || undefined}
            onClick={ask}
          >
            {naming === 'failed' ? t('world.retry') : t('world.squire.make')}
          </button>
          <button
            type="button"
            className="rematch rematch-quiet"
            aria-disabled={naming === 'busy' || undefined}
            onClick={() => {
              if (naming === 'busy') return
              setAnswered(true)
              onDecline()
            }}
          >
            {t('world.squire.notNow')}
          </button>
        </div>
      )}
    </div>
  )
}
