import { useMemo } from 'react'
import { readPlayStyle, SURE_GAMES } from '../../shared/play-style.ts'
import { useText } from '../i18n/store.ts'
import { navigate } from '../online/route.ts'
import { useRecordedGames, wantBot } from './playStyleRecord.ts'
import './Stats.css'

/**
 * "Zo speel jij": a guess at the computer character and level the games of this device look most
 * like, from the last eight the device kept (docs/architecture/computer.md, Reading a player). It
 * is worded as a guess and never as how strong somebody is; with fewer than three games, and for
 * a device that kept none, there is no card.
 */
export function PlayStyleCard() {
  const t = useText()
  const games = useRecordedGames()
  const style = useMemo(() => readPlayStyle(games), [games])
  if (style === null) return null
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
