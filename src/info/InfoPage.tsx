import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import { Link } from '../online/Link.tsx'
import { APP_VERSION } from '../settings/version.ts'
import './Info.css'

const CODE_URL = 'https://github.com/VincentSmedinga/tic-tac-toe-ultra'

/** A subject of the page: its heading, a few sentences, and the places where it is done. */
interface Subject {
  readonly id: string
  readonly title: PlainKey
  readonly body: PlainKey
  readonly links: readonly { readonly to: string; readonly label: PlainKey }[]
}

/** The subjects in the order of issue #133; every sentence is checked against docs/architecture/. */
const SUBJECTS: readonly Subject[] = [
  { id: 'what', title: 'info.what.title', body: 'info.what.body', links: [] },
  {
    id: 'play',
    title: 'info.play.title',
    body: 'info.play.body',
    links: [{ to: '/', label: 'info.toStart' }],
  },
  {
    id: 'fields',
    title: 'info.fields.title',
    body: 'info.fields.body',
    links: [{ to: '/', label: 'info.toStart' }],
  },
  {
    id: 'tools',
    title: 'info.tools.title',
    body: 'info.tools.body',
    links: [{ to: '/', label: 'info.toStart' }],
  },
  {
    id: 'together',
    title: 'info.together.title',
    body: 'info.together.body',
    links: [
      { to: '/samen', label: 'start.local.title' },
      { to: '/', label: 'info.toStart' },
    ],
  },
  {
    id: 'computer',
    title: 'info.computer.title',
    body: 'info.computer.body',
    links: [{ to: '/bot', label: 'computer.title' }],
  },
  {
    id: 'world',
    title: 'info.world.title',
    body: 'info.world.body',
    links: [{ to: '/bot', label: 'computer.title' }],
  },
  {
    id: 'games',
    title: 'info.games.title',
    body: 'info.games.body',
    links: [
      { to: '/spellen', label: 'games.title' },
      { to: '/statistieken', label: 'stats.title' },
    ],
  },
  { id: 'full-screen', title: 'info.fullScreen.title', body: 'info.fullScreen.body', links: [] },
  {
    id: 'looks',
    title: 'info.looks.title',
    body: 'info.looks.body',
    links: [{ to: '/instellingen', label: 'settings.title' }],
  },
]

/**
 * What the game is and how it works, in short sections, each with a link to where the thing is
 * done; and at the end what the settings page held as "Over". It belongs to the settings place
 * (`place.ts`) and is reached from the start screen and the settings page, not from the menu.
 */
export function InfoPage() {
  const t = useText()
  return (
    <div className="start info">
      <h2 className="info-title">{t('info.title')}</h2>

      {SUBJECTS.map(({ id, title, body, links }) => (
        <section key={id} className="choice" aria-labelledby={`info-${id}`}>
          <h2 id={`info-${id}`}>{t(title)}</h2>
          <p>{t(body)}</p>
          {links.length > 0 && (
            <p className="info-links">
              {links.map(({ to, label }) => (
                <Link key={to} to={to}>
                  {t(label)}
                </Link>
              ))}
            </p>
          )}
        </section>
      ))}

      <section className="choice" aria-labelledby="info-about">
        <h2 id="info-about">{t('info.about.title')}</h2>
        <p>{t('info.about.body')}</p>
        <p className="info-small">{t('info.about.version', { version: APP_VERSION })}</p>
        <p className="info-small">{t('info.about.fonts')}</p>
        <p className="info-small">{t('info.about.map')}</p>
        <p className="info-small">
          <a href={CODE_URL} target="_blank" rel="noreferrer">
            {t('info.about.code')}
          </a>
        </p>
      </section>
    </div>
  )
}
