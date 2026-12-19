import type { Tool } from '../../shared/game/index.ts'

/**
 * The drawings of the eraser and the bomb, on the shapes' 64 × 64 field and with their thick
 * wobbly line. They are not shapes: they take the colour of the text, never a player's.
 */
const PATHS: Record<Tool, readonly string[]> = {
  erase: ['M8 42 L34 12 L56 30 L31 58 L19 57 L8 42 L10 39', 'M20 29 L43 47', 'M42 58 L58 57'],
  bomb: [
    'M30 20 C18 21 10 29 11 40 C12 52 21 57 32 57 C43 57 53 50 52 39 C51 27 42 20 30 20',
    'M25 20 L26 12 L39 13 L38 21',
    'M33 12 C35 5 43 4 46 10',
    'M52 4 L48 9',
    'M57 14 L51 15',
  ],
}

/** A tool's drawing; a `used` one is faded and struck through. The words are on what holds it. */
export function ToolIcon({ tool, used = false }: { tool: Tool; used?: boolean }) {
  return (
    <svg
      className="tool-icon"
      data-used={used || undefined}
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      strokeWidth={6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className="tool-drawing">
        {PATHS[tool].map((path) => (
          <path key={path} d={path} />
        ))}
      </g>
      {used && <path className="tool-strike" d="M8 56 L56 8" />}
    </svg>
  )
}
