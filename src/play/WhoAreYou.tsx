import { useId } from 'react'
import { useText } from '../i18n/store.ts'
import { useShapeNames } from '../shapes/names.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import './WhoAreYou.css'

interface WhoAreYouProps {
  /** The players on the screen, in turn order. */
  shapes: readonly ShapeId[]
  /** The place of the player who is this device's owner (0 for the first), or null for nobody. */
  value: number | null
  onChange: (value: number | null) => void
}

/**
 * "Wie ben jij?": which of the players on this screen is the one whose play style the device keeps,
 * or none of them. A plain group of radio buttons, so it works with the keyboard as any other.
 */
export function WhoAreYou({ shapes, value, onChange }: WhoAreYouProps) {
  const t = useText()
  const name = useId()
  const shapeNames = useShapeNames()
  return (
    <fieldset className="who-are-you">
      <legend>{t('style.who.legend')}</legend>
      <p className="who-hint">{t('style.who.hint')}</p>
      <div className="who-options">
        {shapes.map((shape, index) => (
          <label key={index} className="who-option">
            <input
              type="radio"
              name={name}
              checked={value === index}
              onChange={() => {
                onChange(index)
              }}
            />
            <ShapeIcon shape={shape} size={24} decorative />
            <span>
              {t('style.who.player', { number: index + 1, shape: shapeNames.name(shape) })}
            </span>
          </label>
        ))}
        <label className="who-option">
          <input
            type="radio"
            name={name}
            checked={value === null}
            onChange={() => {
              onChange(null)
            }}
          />
          <span>{t('style.who.nobody')}</span>
        </label>
      </div>
    </fieldset>
  )
}
