import { useMemo } from 'react'
import { MIN_GAMES, readPlayStyle, SURE_GAMES } from '../../shared/play-style.ts'
import { useText } from '../i18n/store.ts'
import { navigate } from '../online/route.ts'
import { useRecordedGames, wantBot } from './playStyleRecord.ts'
import './Stats.css'

/**
 * "Zo speel jij": a guess at the computer character and level the games of this device look most
 * like, from the last eight the device kept (docs/architecture/computer.md, Reading a player). It
 * is worded as a guess and never as how strong somebody is. With fewer than three games, and for
 * a device that kept none, the card is still there and says how many games are missing and which
 * games count, so that nobody has to wonder where it is.
 */
export function PlayStyleCard() {
  const t = useText()
  const games = useRecordedGames()
  const style = useMemo(() => readPlayStyle(games), [games])
  if (style === null) return <NeedMoreGames kept={games.length} />
  const { character, level } = style
  // The character is read worse where a player misses wins and blocks, or looks far ahead.
  const sure = level === 'medium'
  const preliminary = style.games < SURE_GAMES
  const count = t('count.games', { count: style.games })
  return (
    <section className="stats-card play-style" aria-labelledby="play-style-title">
      <h2 id="play-style-title">{t('style.title')}</h2>
      {character !== null && (
        <p className="play-style-character">
          {t(sure ? 'style.character' : 'style.characterUnsure', {
            character: t(`computer.character.${character}`),
          })}
        </p>
      )}
      <p className="play-style-level">{t(`style.level.${level}`)}</p>
      <p className="stats-note" data-preliminary={preliminary || undefined}>
        {t(preliminary ? 'style.basisPreliminary' : 'style.basis', { games: count })}
      </p>
      <p className="stats-note">{t('style.guess')}</p>
      <button
        type="button"
        className="button button-primary"
        onClick={() => {
          wantBot({ level, character: character ?? 'balanced' })
          navigate('/bot')
        }}
      >
        {t('style.play')}
      </button>
    </section>
  )
}

/** The card before there is a guess: how far the device is, and which games count. */
function NeedMoreGames({ kept }: { kept: number }) {
  const t = useText()
  const shown = Math.min(kept, MIN_GAMES)
  // Three kept games that can't be replayed still leave one to go.
  const missing = Math.max(1, MIN_GAMES - kept)
  return (
    <section className="stats-card play-style" aria-labelledby="play-style-title">
      <h2 id="play-style-title">{t('style.title')}</h2>
      <p className="play-style-level">{t('style.need', { count: missing })}</p>
      <p>{t('style.intro')}</p>
      <p className="stats-note">{t('style.progress', { kept: shown, needed: MIN_GAMES })}</p>
      <div className="play-style-steps" aria-hidden="true">
        {Array.from({ length: MIN_GAMES }, (_, index) => (
          <span key={index} data-kept={index < shown || undefined} />
        ))}
      </div>
      <h3 className="play-style-counts">{t('style.counts.title')}</h3>
      <p className="stats-note">{t('style.counts.tools')}</p>
      <p className="stats-note">{t('style.counts.squires')}</p>
      <p className="stats-note">{t('style.counts.moves')}</p>
      <p className="stats-note">
        {t('style.counts.who', { who: t('style.who.legend'), nobody: t('style.who.nobody') })}
      </p>
    </section>
  )
}
