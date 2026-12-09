import type { HouseState } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import { GameItem } from '../games/GamesPage.tsx'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { navigate, roomPath } from '../online/route.ts'
import { fieldLabel } from '../play/field.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { nameOf } from './names.ts'
import '../games/Games.css'

interface HouseGamesProps {
  state: HouseState
  /** The games played in the rooms of the house, newest first; null while they are fetched. */
  played: readonly GameSummary[] | null
  /** The played games could not be fetched. */
  failed?: boolean
}

/**
 * "Spellen in het huis": the games being played in rooms of the house, with who plays, the field and
 * "Kijk mee" for somebody who is free, and the games that were played, with who won, each a link
 * to watch it again. Nothing while the house has neither.
 */
export function HouseGames({ state, played, failed = false }: HouseGamesProps) {
  const t = useText()
  const { list } = useFormat()
  const running = state.games ?? []
  const done = played ?? []
  if (running.length === 0 && done.length === 0 && !failed) return null
  const free = state.members.find((member) => member.id === state.you)?.status === 'free'
  const member = (id: string) => state.members.find((candidate) => candidate.id === id)

  return (
    <section className="house-games" aria-labelledby="house-games-title">
      <h3 id="house-games-title">{t('house.games.title')}</h3>
      {running.length > 0 && (
        <>
          <h4 id="house-games-playing">{t('house.games.playing')}</h4>
          <ul className="house-game-list" aria-labelledby="house-games-playing">
            {running.map((game) => {
              const players = game.players.flatMap((id) => {
                const found = member(id)
                return found ? [found] : []
              })
              const names = list(players.map((player) => nameOf(t, player)))
              return (
                <li key={game.room} className="house-game">
                  <span className="game-players">
                    {players.map((player) => (
                      <span key={player.id} className="game-player">
                        {player.shape !== undefined && (
                          <ShapeIcon shape={player.shape} size={28} decorative />
                        )}
                        {nameOf(t, player)}
                      </span>
                    ))}
                  </span>
                  <span className="game-when">
                    {fieldLabel(t, game.field)}
                    {game.guests.length > 0 &&
                      ` · ${t('house.games.watchers', { count: game.guests.length })}`}
                  </span>
                  {free && (
                    <button
                      type="button"
                      className="button"
                      aria-label={t('house.games.watchLabel', { names })}
                      onClick={() => {
                        navigate(roomPath(game.room))
                      }}
                    >
                      {t('house.games.watch')}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {failed && (
        <p className="message" role="alert">
          {t('house.games.failed')}
        </p>
      )}
      {done.length > 0 && (
        <>
          <h4 id="house-games-played">{t('house.games.played')}</h4>
          <ol className="game-list" aria-labelledby="house-games-played">
            {done.map((game) => (
              <li key={game.id}>
                <GameItem game={game} />
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
