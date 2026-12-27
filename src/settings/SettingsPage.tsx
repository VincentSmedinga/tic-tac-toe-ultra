import { useState } from 'react'
import { MAX_NAME_LENGTH } from '../../shared/protocol.ts'
import { AppearanceControls } from '../appearance/AppearanceControls.tsx'
import { LanguageControl } from '../appearance/LanguageControl.tsx'
import { useText } from '../i18n/store.ts'
import { getName, setName } from '../online/identity.ts'
import { Link } from '../online/Link.tsx'
import { clearRecordedGames, useRecordedGames } from '../stats/playStyleRecord.ts'
import { InstallHint } from '../pwa/InstallHint.tsx'
import { isStandalone, useCanInstall, useShowIosTip } from '../pwa/install.ts'
import './Settings.css'

/**
 * The settings: how the game looks, the language, the name, how to put the game on a home screen,
 * and the way to the page that explains the game (`InfoPage`). Everything is kept per device and
 * applied at once; nothing is sent anywhere.
 */
export function SettingsPage() {
  const t = useText()
  const [name, setNameState] = useState(getName)
  // The app's own section is only there where there is something to say (see InstallHint).
  const canInstall = useCanInstall()
  const showTip = useShowIosTip()
  const kept = useRecordedGames().length
  const offerApp = (canInstall && !isStandalone()) || showTip

  return (
    <div className="start settings">
      <h2 className="settings-title">{t('settings.title')}</h2>

      <section className="choice" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance">{t('appearance.label')}</h2>
        <AppearanceControls />
      </section>

      <section className="choice settings-language" aria-label={t('appearance.language')}>
        <LanguageControl />
      </section>

      <section className="choice" aria-labelledby="settings-who">
        <h2 id="settings-who">{t('start.who.title')}</h2>
        <div className="field">
          <label htmlFor="settings-name">{t('start.who.name')}</label>
          <input
            id="settings-name"
            name="given-name"
            type="text"
            // "given-name" is what makes Safari offer the name from the Contacts app.
            autoComplete="given-name"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={MAX_NAME_LENGTH}
            value={name}
            onChange={(event) => {
              setNameState(event.target.value)
              setName(event.target.value)
            }}
          />
        </div>
      </section>

      {kept > 0 && (
        <section className="choice" aria-labelledby="settings-style">
          <h2 id="settings-style">{t('style.kept.title')}</h2>
          <p>{t('style.kept.count', { games: t('count.games', { count: kept }) })}</p>
          <p>{t('style.clearHelp')}</p>
          <p>
            <Link to="/statistieken">{t('style.open')}</Link>
          </p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              clearRecordedGames()
            }}
          >
            {t('style.clear')}
          </button>
        </section>
      )}

      {offerApp && (
        <section className="choice" aria-labelledby="settings-app">
          <h2 id="settings-app">{t('settings.app.title')}</h2>
          <InstallHint />
        </section>
      )}

      {/* What the game is, and how it works, is on a page of its own. */}
      <p className="settings-info">
        <Link to="/info">{t('info.open')}</Link>
      </p>
    </div>
  )
}
