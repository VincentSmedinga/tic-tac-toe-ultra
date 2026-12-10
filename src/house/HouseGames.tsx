import type { HouseState } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import { GameItem } from '../games/GamesPage.tsx'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { Link } from '../online/Link.tsx'
import { navigate, roomPath, worldPath } from '../online/route.ts'
import { botName } from '../play/computer.ts'
import { fieldLabel } from '../play/field.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { nameOf } from './names.ts'
import '../games/Games.css'

interface HouseGamesProps {
  state: HouseState
  /** The games played in the rooms of the house, newest first; null while they are fetched. */
  played: readonly GameSummary[] | null
  /** The played games could not be fetched. */
  failed?: boolean
  /** How each of the house's worlds goes, by its id; missing while it is asked. */
  worlds?: Readonly<Record<string, WorldView | 'failed'>>
}

/**
 * "Spellen in het huis": the games being played in rooms of the house, with who plays, the field and
 * "Kijk mee" for somebody who is free, and the games that were played, with who won, each a link
 * to watch it again, and the worlds its people started together (#160), each with how it goes and a
 * link to it. Nothing while the house has none of these.
 */
export function HouseGames({ state, played, failed = false, worlds = {} }: HouseGamesProps) {
  const t = useText()
  const { list } = useFormat()
  const shapes = useShapeNames()
  const running = state.games ?? []
  const done = played ?? []
  const started = state.worlds ?? []
  if (running.length === 0 && done.length === 0 && started.length === 0 && !failed) return null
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
              // The bots play along after the people: "Bot", or "Bot 1", "Bot 2" … (#139).
              const bots = (game.bots ?? []).map((shape, index, all) => ({
                shape,
                name: botName(t, index, all.length),
              }))
              const names = list([
                ...players.map((player) => nameOf(t, player)),
                ...bots.map(({ name }) => name),
              ])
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
                    {bots.map((bot) => (
                      <span key={bot.shape} className="game-player">
                        <ShapeIcon shape={bot.shape} size={28} decorative />
                        {bot.name}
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
      {started.length > 0 && (
        <>
          <h4 id="house-games-worlds">{t('worlds.title')}</h4>
          <ul className="house-game-list" aria-labelledby="house-games-worlds">
            {started.map((world) => {
              const names = list(world.players.map((player) => nameOf(t, player)))
              const view = worlds[world.id]
              let how: string | null = null
              if (view !== undefined && view !== 'failed') {
                const winner = view.players.find(({ id }) => id === view.winner)
                if (winner !== undefined) {
                  // As the house calls them (with a number for a shared name); shapes are unique in a world.
                  const player = world.players.find(({ shape }) => shape === winner.shape)
                  const name =
                    player !== undefined
                      ? nameOf(t, player)
                      : winner.name === ''
                        ? shapes.title(winner.shape)
                        : winner.name
                  how = t('house.worlds.won', { name })
                } else {
                  how = t(view.endedAt === null ? 'house.worlds.going' : 'worlds.over')
                }
              }
              return (
                <li key={world.id} className="house-game">
                  <span className="game-players">
                    {world.players.map((player) => (
                      <span key={player.shape} className="game-player">
                        <ShapeIcon shape={player.shape} size={28} decorative />
                        {nameOf(t, player)}
                      </span>
                    ))}
                  </span>
                  <span className="game-when">
                    {t('house.worlds.row', {
                      map: t(`world.map.name.${world.map}`),
                      field: fieldLabel(t, world.field),
                    })}
                    {how !== null && ` · ${how}`}
                  </span>
                  <Link
                    to={worldPath(world.id)}
                    className="button"
                    aria-label={t('house.worlds.viewLabel', { names })}
                  >
                    {t('worlds.view')}
                  </Link>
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
