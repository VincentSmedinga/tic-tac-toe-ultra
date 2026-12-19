import { useEffect, useState } from 'react'
import type { Bot } from '../../shared/game/index.ts'
import type { StoredGame } from '../../shared/protocol.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { CopyLink } from '../online/CopyLink.tsx'
import { roomApi } from '../online/api.ts'
import type { RoomApi, RoomSettings } from '../online/api.ts'
import { Link } from '../online/Link.tsx'
import { gamePath, navigate, roomPath, worldPath } from '../online/route.ts'
import { hasCharacters } from '../../shared/bots.ts'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import { fieldLabel } from '../play/field.ts'
import { keptNames, shapeOf, usePlayerNames } from '../play/players.ts'
import { Replay } from '../replay/Replay.tsx'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { countryName } from '../world/countryNames.ts'
import { gamesApi } from './api.ts'
import type { GamesApi } from './api.ts'
import '../online/Online.css'
import './Games.css'

interface GamePageProps {
  id: string
  api?: GamesApi
  rooms?: RoomApi
}

type Loaded = { status: 'loading' | 'missing' | 'failed' } | { status: 'ready'; game: StoredGame }

/** A finished game at its own address: anyone who has the link can watch it, move by move. */
export function GamePage({ id, api = gamesApi, rooms = roomApi }: GamePageProps) {
  const t = useText()
  const { dateTime } = useFormat()
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [again, setAgain] = useState<'idle' | 'busy' | 'failed'>('idle')

  useEffect(() => {
    let current = true
    api.getGame(id).then(
      (game) => {
        if (current) setLoaded(game ? { status: 'ready', game } : { status: 'missing' })
      },
      () => {
        if (current) setLoaded({ status: 'failed' })
      },
    )
    return () => {
      current = false
    }
  }, [api, id, attempt])

  // A new room for a new game, on the same field and with the tools this one had: the players choose their shapes again, which
  // they do in every room.
  async function playAgain(settings: RoomSettings) {
    setAgain('busy')
    try {
      navigate(roomPath(await rooms.createRoom(settings)))
    } catch {
      setAgain('failed')
    }
  }

  return (
    <div className="game-page">
      {loaded.status === 'loading' && <p role="status">{t('gamePage.loading')}</p>}

      {loaded.status === 'missing' && (
        <p className="message" role="alert">
          {t('gamePage.missing')}
        </p>
      )}

      {loaded.status === 'failed' && (
        <>
          <p className="message" role="alert">
            {t('gamePage.failed')}
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setLoaded({ status: 'loading' })
              setAttempt((count) => count + 1)
            }}
          >
            {t('common.retry')}
          </button>
        </>
      )}

      {loaded.status === 'ready' && (
        <>
          <h2>{t('gamePage.title', { date: dateTime(loaded.game.finishedAt, 'long') })}</h2>
          {loaded.game.config.tools ? (
            <>
              <p className="field-label">
                {fieldLabel(t, loaded.game.config)} · {t('gamePage.tools')}
              </p>
              {/* A turn with the eraser or the bomb is no move, so the game is counted in turns. */}
              <p className="field-label">
                {t('gamePage.turns', { count: loaded.game.moves.length })}
              </p>
            </>
          ) : (
            loaded.game.config.outline !== undefined && (
              <p className="field-label">{fieldLabel(t, loaded.game.config)}</p>
            )
          )}
          {/* The sides of a game with helpers, in the replay, say who played and how. */}
          {!loaded.game.config.helpers?.length &&
            loaded.game.players.some(({ ai }) => ai !== undefined) && (
              <Players game={loaded.game} />
            )}
          <Replay
            config={loaded.game.config}
            moves={loaded.game.moves}
            players={loaded.game.players}
          />
          {loaded.game.config.tools && <p className="field-label">{t('gamePage.unjudged')}</p>}
          <button
            type="button"
            className="button button-primary"
            disabled={again === 'busy'}
            onClick={() => {
              const { width, height, winLength, outline, tools } = loaded.game.config
              void playAgain({
                width,
                height,
                winLength,
                ...(outline === undefined ? {} : { outline }),
                ...(tools ? { tools } : {}),
              })
            }}
          >
            {t('gamePage.again')}
          </button>
          {again === 'failed' && (
            <p className="message" role="alert">
              {t('common.createRoomFailed')}
            </p>
          )}
          {loaded.game.worldId !== undefined && (
            <Link to={worldPath(loaded.game.worldId)} className="button">
              {t('gamePage.toWorld')}
            </Link>
          )}
          <CopyLink
            link={`${window.location.origin}${gamePath(loaded.game.id)}`}
            lead={t('gamePage.share')}
          />
        </>
      )}
    </div>
  )
}

/**
 * Who played a game with bots, each bot with how it played: "Bot 2 (hart) · Moeilijk · Aanvaller",
 * without the character on a field where there is none to choose; the bot of a battle of a world
 * by its country, "Frankrijk · Moeilijk · Wildebras".
 */
function Players({ game }: { game: StoredGame }) {
  const t = useText()
  const { labelOf } = usePlayerNames()
  const names = keptNames(t, game.players)
  const characters = hasCharacters(game.config)
  const botLabel = (name: string, { level, character }: Bot) =>
    characters
      ? t('gamePage.bot', {
          name,
          level: t(LEVEL_NAMES[level]),
          character: t(CHARACTER_NAMES[character]),
        })
      : t('gamePage.botLevel', { name, level: t(LEVEL_NAMES[level]) })
  return (
    <ul className="game-players game-page-players" aria-label={t('gamePage.players')}>
      {game.players.map(({ id, ai, country }) => {
        const name = labelOf(id, names.get(id))
        return (
          <li key={id} className="game-player">
            <ShapeIcon shape={shapeOf(id)} size={28} decorative />
            {ai === undefined
              ? name
              : country === undefined
                ? botLabel(name, ai)
                : // The bot of a battle of a world, as the battle called it.
                  t('world.battle.opponent', {
                    country: countryName(t, country),
                    level: t(LEVEL_NAMES[ai.level]),
                    character: t(CHARACTER_NAMES[ai.character]),
                  })}
          </li>
        )
      })}
    </ul>
  )
}
