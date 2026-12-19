import { useText } from '../i18n/store.ts'
import { ToolIcon } from './ToolIcon.tsx'
import './ToolsChoice.css'

/** "Met bom en gum", for everybody who is about to play such a game. */
export function ToolsSaid() {
  const t = useText()
  return (
    <p className="tools-said">
      <ToolIcon tool="bomb" />
      {t('tools.game')}
      <ToolIcon tool="erase" />
    </p>
  )
}
