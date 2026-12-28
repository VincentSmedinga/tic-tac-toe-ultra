import { useId } from 'react'
import { useText } from '../i18n/store.ts'
import './EasierChoice.css'

/**
 * "Makkelijkere wereld", under the map where a world is made (issue #280): unticked, and when
 * ticked the world's Moeilijke countries play as Gemiddelde ones (`playedLevel`). A checkbox with
 * its hint tied to it, so a screen reader reads both.
 */
export function EasierChoice({
  value,
  onChange,
}: {
  value: boolean
  onChange: (value: boolean) => void
}) {
  const t = useText()
  const id = useId()
  return (
    <div className="easier-choice">
      <input
        id={id}
        type="checkbox"
        checked={value}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          onChange(event.target.checked)
        }}
      />
      <label htmlFor={id}>{t('world.easier.label')}</label>
      <p id={`${id}-hint`} className="easier-choice-hint">
        {t('world.easier.hint')}
      </p>
    </div>
  )
}
