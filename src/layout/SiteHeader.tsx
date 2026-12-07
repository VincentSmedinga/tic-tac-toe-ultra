import { Wordmark } from '../appearance/Wordmark.tsx'
import './SiteHeader.css'

/**
 * The top of every screen: the name of the game. On a phone, while a game is on the screen, it shows
 * nothing and the board has the room: the title is there for a screen reader only (the CSS keys on
 * `data-screen="game"` of `.app`), and the way back to the start is the first tab of the menu.
 */
export function SiteHeader() {
  return (
    <header className="site-header">
      <Wordmark />
    </header>
  )
}
