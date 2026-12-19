import { useText } from '../i18n/store.ts'
import type { Tools } from './useTools.ts'

/**
 * The row under the board of a game with tools: "Toch niet" and the button that uses the aimed
 * tool. It keeps its room while no tool is held, unseen, so the board never moves.
 */
export function ToolActions({ tools }: { tools: Tools }) {
  const t = useText()
  return (
    <div
      className="tool-actions"
      role="group"
      aria-label={t('tools.actions')}
      data-idle={tools.held === null || undefined}
    >
      <button type="button" className="rematch rematch-quiet" onClick={tools.cancel}>
        {t('tools.cancel')}
      </button>
      <button
        type="button"
        className="rematch tool-confirm"
        aria-disabled={tools.aimed.length === 0}
        onClick={tools.confirm}
      >
        {t(tools.held === 'bomb' ? 'tools.confirmBomb' : 'tools.confirmErase')}
      </button>
    </div>
  )
}
