import { allowsTools } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { useText } from '../i18n/store.ts'
import { ToolIcon } from './ToolIcon.tsx'
import './ToolsChoice.css'

/**
 * "Bom en gum" under the field of a new game: off unless chosen. A field that is too small for
 * the tools shows the card disabled and off; what was chosen is kept for a bigger field.
 */
export function ToolsChoice({
  value,
  field,
  onChange,
}: {
  value: boolean
  field: FieldSettings
  onChange: (value: boolean) => void
}) {
  const t = useText()
  const allowed = allowsTools(field)
  return (
    <fieldset className="tools-choice">
      <legend className="sr-only">{t('tools.setting')}</legend>
      <p className="tools-choice-title" aria-hidden="true">
        <ToolIcon tool="bomb" />
        {t('tools.setting')}
        <ToolIcon tool="erase" />
      </p>
      <div className="tools-choice-buttons">
        {([false, true] as const).map((on) => (
          <button
            key={String(on)}
            type="button"
            disabled={!allowed}
            aria-pressed={(allowed && value) === on}
            onClick={() => {
              onChange(on)
            }}
          >
            {t(on ? 'tools.on' : 'tools.off')}
          </button>
        ))}
      </div>
      <p className="tools-choice-explain">{t(allowed ? 'tools.explain' : 'tools.tooSmall')}</p>
    </fieldset>
  )
}
