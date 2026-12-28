import { PLAYER_LIMITS } from '../../shared/room.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { useText } from '../i18n/store.ts'
import './PlayerCount.css'

interface PlayerCountProps {
  /** The id of the choice, unique on the page. */
  id: string
  value: number
  /** The most players the field takes (`maxPlayers`): the choice goes from two up to it. */
  max: number
  /**
   * What sets the most players: the field, or the map of a world (`worldPlayersMax`), whose name
   * the text gives as its reason.
   */
  limitedBy?: 'field' | { readonly map: MapId }
  /** The most there can ever be here: twelve for a game, sixteen for a world; the note shows below it. */
  ceiling?: number
  onChange: (count: number) => void
}

/**
 * "Aantal spelers", on the start screens: from two up to what the field takes, and under it how
 * many that is when the field takes fewer than twelve.
 */
export function PlayerCount({
  id,
  value,
  max,
  limitedBy = 'field',
  ceiling = PLAYER_LIMITS.max,
  onChange,
}: PlayerCountProps) {
  const t = useText()
  const limited = max < ceiling
  const note = `${id}-limit`
  return (
    <>
      <div className="player-count-row">
        <label htmlFor={id}>{t('play.playerCount')}</label>
        <select
          id={id}
          className="player-count"
          value={value}
          aria-describedby={limited ? note : undefined}
          onChange={(event) => {
            onChange(Number(event.target.value))
          }}
        >
          {Array.from(
            { length: max - PLAYER_LIMITS.min + 1 },
            (_, index) => PLAYER_LIMITS.min + index,
          ).map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </div>
      {limited && (
        <p id={note} className="player-count-limit">
          {limitedBy === 'field'
            ? t('play.fieldMaxPlayers', { count: max })
            : t('play.worldMaxPlayers', { count: max, map: t(`world.map.name.${limitedBy.map}`) })}
        </p>
      )}
    </>
  )
}
