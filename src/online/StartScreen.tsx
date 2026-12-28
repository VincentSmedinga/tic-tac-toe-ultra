import { useEffect, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { HOUSE_CODE_LENGTH } from '../../shared/house.ts'
import { houseCodeSchema } from '../../shared/house-protocol.ts'
import { DEFAULT_MAP, roomCodeSchema } from '../../shared/protocol.ts'
import {
  allowsTools,
  CLASSIC_FIELD,
  DEFAULT_PLAYERS,
  maxPlayers,
  PLAYER_LIMITS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import type { MapId } from '../../shared/world/maps.ts'
import {
  DEFAULT_WORLD_FIELD,
  WORLD_PLAYERS_LIMIT,
  isWorldField,
  worldPlayersMax,
} from '../../shared/world/rules.ts'
import { Rich } from '../i18n/Rich.tsx'
import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import { Choices } from '../play/Choices.tsx'
import { FieldPicker } from '../play/FieldPicker.tsx'
import { PlayerCount } from '../play/PlayerCount.tsx'
import { ToolsChoice } from '../play/ToolsChoice.tsx'
import { loadWorldMap } from '../world/loadMap.ts'
import type { LoadMap } from '../world/loadMap.ts'
import { EasierChoice } from '../world/EasierChoice.tsx'
import { MapPicker } from '../world/MapPicker.tsx'
import { fieldLabel, isClassic } from '../play/field.ts'
import type { HouseApi } from '../house/api.ts'
import { houseApi as browserHouseApi } from '../house/api.ts'
import type { RoomApi } from './api.ts'
import { roomApi } from './api.ts'
import {
  clearLastHouse,
  clearLastRoom,
  getLastHouse,
  getLastRoom,
  getName,
  getRoomChoice,
  setRoomChoice,
} from './identity.ts'
import { Link } from './Link.tsx'
import { housePath, navigate, roomPath } from './route.ts'
import './Online.css'

interface StartScreenProps {
  /** Set when the address of a room or a house was no code. */
  notice?: 'bad-code' | 'bad-house-code'
  api?: RoomApi
  houseApi?: HouseApi
  /** The drawings of the maps on the tiles "Kaart"; the real ones are fetched. */
  loadMap?: LoadMap
}

/**
 * What can be in the field for a code: a room's code (only the letters it has, in capitals, no
 * longer than a code), or a house's once there is a digit in it (only digits, no more than six).
 */
function cleanCode(text: string): string {
  if (/\d/.test(text)) return text.replace(/\D/g, '').slice(0, HOUSE_CODE_LENGTH)
  const letters = new RegExp(`[^${ROOM_CODE_ALPHABET}]`, 'g')
  return text.toUpperCase().replace(letters, '').slice(0, ROOM_CODE_LENGTH)
}

/** Where you start: a new room, a house, a room or house of someone else, or a game on this screen alone. */
export function StartScreen({
  notice,
  api = roomApi,
  houseApi = browserHouseApi,
  loadMap = loadWorldMap,
}: StartScreenProps) {
  const t = useText()
  // The name is chosen on the settings page; the start screen only says whose it is.
  const name = getName()
  const [code, setCode] = useState('')
  // Which choice a message is about, so that it shows in that choice and not somewhere else.
  // The message is kept as its key, so that it changes language with the page.
  const [message, setMessage] = useState<{
    card: 'create' | 'house' | 'join'
    key: PlainKey
  } | null>(
    notice === 'bad-code'
      ? { card: 'join', key: 'start.badCode' }
      : notice === 'bad-house-code'
        ? { card: 'join', key: 'start.badHouseCode' }
        : null,
  )
  const [busy, setBusy] = useState(false)
  // A new room is made with what the last one was made with, and a classic room the first time.
  const [last] = useState(getRoomChoice)
  const [field, setFieldState] = useState<FieldSettings>(last?.field ?? CLASSIC_FIELD)
  const [players, setPlayersState] = useState(last?.players ?? DEFAULT_PLAYERS)
  // One game in the room, or a world its people play together: the choice of "Tegen een bot".
  const [world, setWorldState] = useState(last?.world === true)
  // The eraser and the bomb, which a world never has and a small field doesn't use.
  const [tools, setTools] = useState(last?.tools === true)
  const withTools = tools && !world && allowsTools(field)
  // The map of that world: Europa first, every time, as in Nieuwe wereld (#181).
  const [map, setMap] = useState<MapId>(DEFAULT_MAP)
  const [easier, setEasier] = useState(false)
  // The way to change them is behind a line that says what they are.
  const [adjusting, setAdjusting] = useState(false)
  // The room this browser last sat in, when it is still there: a way back after going to the start.
  const [resume, setResume] = useState<string | null>(null)
  // The same for the house this browser was last in.
  const [resumeHouse, setResumeHouse] = useState<string | null>(null)

  useEffect(() => {
    const last = getLastRoom()
    if (last === null) return
    let current = true
    void api
      .roomExists(last)
      .then((exists) => {
        if (!current) return
        if (exists) setResume(last)
        else clearLastRoom()
      })
      .catch(() => {
        // Can't ask just now: leave the offer out, the choices below still work.
      })
    return () => {
      current = false
    }
  }, [api])

  useEffect(() => {
    const last = getLastHouse()
    if (last === null) return
    let current = true
    void houseApi
      .houseExists(last)
      .then((exists) => {
        if (!current) return
        if (exists) setResumeHouse(last)
        else clearLastHouse()
      })
      .catch(() => {
        // Can't ask just now: leave the offer out.
      })
    return () => {
      current = false
    }
  }, [houseApi])

  /** The most players: what the field takes, or in a world what its map takes (not the field). */
  const most = (of: FieldSettings, inWorld: boolean, onMap: MapId = map) =>
    inWorld ? worldPlayersMax(onMap) : maxPlayers(of)

  function choose(next: {
    field?: FieldSettings
    players?: number
    world?: boolean
    tools?: boolean
  }) {
    const inWorld = next.world ?? world
    // A world is never played on a small field: 7 × 7 with five in a row when it was one.
    const wanted = next.field ?? field
    const nextField = inWorld && !isWorldField(wanted) ? DEFAULT_WORLD_FIELD : wanted
    // A number of players the new choice doesn't take becomes the most it does.
    const fits = Math.min(next.players ?? players, most(nextField, inWorld))
    setWorldState(inWorld)
    setFieldState(nextField)
    setPlayersState(fits)
    const keepTools = next.tools ?? tools
    setTools(keepTools)
    setRoomChoice({
      players: fits,
      field: nextField,
      ...(inWorld ? { world: true } : {}),
      ...(keepTools ? { tools: true } : {}),
    })
  }

  async function createRoom() {
    setBusy(true)
    setMessage(null)
    try {
      const settings = {
        ...field,
        players,
        ...(world
          ? { world: true as const, map, ...(easier ? { easier: true as const } : {}) }
          : {}),
        ...(withTools ? { tools: true as const } : {}),
      }
      navigate(roomPath(await api.createRoom(settings)))
    } catch {
      setMessage({ card: 'create', key: 'common.createRoomFailed' })
      setBusy(false)
    }
  }

  async function createHouse() {
    setBusy(true)
    setMessage(null)
    try {
      navigate(housePath(await houseApi.createHouse()))
    } catch {
      setMessage({ card: 'house', key: 'start.house.failed' })
      setBusy(false)
    }
  }

  /** The code is a room's or a house's: the field takes both, and the code says which. */
  async function join(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const house = houseCodeSchema.safeParse(code).success
    if (!house && !roomCodeSchema.safeParse(code).success) {
      setMessage({ card: 'join', key: 'start.codeKinds' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      if (house ? await houseApi.houseExists(code) : await api.roomExists(code)) {
        navigate(house ? housePath(code) : roomPath(code))
        return
      }
      setMessage({ card: 'join', key: house ? 'start.noSuchHouse' : 'start.noSuchRoom' })
    } catch {
      setMessage({ card: 'join', key: house ? 'start.searchHouseFailed' : 'start.searchFailed' })
    }
    setBusy(false)
  }

  const alert = (card: 'create' | 'house' | 'join') =>
    message?.card === card && (
      <p className="message" role="alert">
        {t(message.key)}
      </p>
    )

  return (
    <div className="start">
      {resume !== null && (
        <section className="choice choice-primary" aria-labelledby="resume-title">
          <h2 id="resume-title">{t('start.resume.title')}</h2>
          <p>
            <Rich
              text="start.resume.body"
              values={{ code: <strong className="resume-code">{resume}</strong> }}
            />
          </p>
          <Link to={roomPath(resume)} className="button button-primary">
            {t('start.resume.link', { code: resume })}
          </Link>
        </section>
      )}

      {resumeHouse !== null && (
        <section className="choice choice-primary" aria-labelledby="resume-house-title">
          <h2 id="resume-house-title">{t('start.resumeHouse.title')}</h2>
          <p>
            <Rich
              text="start.resumeHouse.body"
              values={{ code: <strong className="resume-code">{resumeHouse}</strong> }}
            />
          </p>
          <Link to={housePath(resumeHouse)} className="button button-primary">
            {t('start.resumeHouse.link', { code: resumeHouse })}
          </Link>
        </section>
      )}

      <section className="choice choice-primary" aria-labelledby="create-title">
        <h2 id="create-title">{t('start.create.title')}</h2>
        <p>{t('start.create.body')}</p>
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => {
            void createRoom()
          }}
        >
          {t('start.create.button')}
        </button>
        <button
          type="button"
          className="adjust"
          aria-expanded={adjusting}
          aria-controls="create-options"
          onClick={() => {
            setAdjusting(!adjusting)
          }}
        >
          {world
            ? t('start.create.summaryWorld', {
                map: t(`world.map.name.${map}`),
                count: players,
                field: fieldLabel(t, field),
              })
            : t('start.create.summary', { count: players, field: fieldLabel(t, field) })}
          {withTools && ` · ${t('gamePage.tools')}`} · {t('start.create.adjust')}
        </button>
        {adjusting && (
          <div id="create-options" className="create-options">
            <Choices
              legend={t('world.mode.legend')}
              value={world ? 'world' : 'single'}
              choices={[
                { id: 'single', name: t('world.mode.single') },
                { id: 'world', name: t('world.mode.world') },
              ]}
              onChange={(mode) => {
                choose({ world: mode === 'world' })
              }}
            />
            {world && (
              <MapPicker
                value={map}
                onChange={(next) => {
                  setMap(next)
                  // A map that takes fewer players than are chosen brings the number down.
                  const fits = Math.min(players, worldPlayersMax(next))
                  if (fits !== players) choose({ players: fits })
                }}
                load={loadMap}
              />
            )}
            {world && <EasierChoice value={easier} onChange={setEasier} />}
            <PlayerCount
              id="player-count"
              value={players}
              max={most(field, world)}
              limitedBy={world ? { map } : 'field'}
              ceiling={world ? WORLD_PLAYERS_LIMIT : PLAYER_LIMITS.max}
              onChange={(count) => {
                choose({ players: count })
              }}
            />
            {players > 2 && isClassic(field) && (
              <p className="field-tip">{t('start.create.biggerIsNicer')}</p>
            )}
            <FieldPicker
              value={field}
              onChange={(next) => {
                choose({ field: next })
              }}
              {...(world ? { allowed: isWorldField } : {})}
            />
            {!world && (
              <ToolsChoice
                value={tools}
                field={field}
                onChange={(on) => {
                  choose({ tools: on })
                }}
              />
            )}
          </div>
        )}
        {alert('create')}
      </section>

      <section className="choice" aria-labelledby="house-title">
        <h2 id="house-title">{t('start.house.title')}</h2>
        <p>{t('start.house.body')}</p>
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => {
            void createHouse()
          }}
        >
          {t('start.house.button')}
        </button>
        {alert('house')}
      </section>

      <section className="choice" aria-labelledby="join-title">
        <h2 id="join-title">{t('start.join.title')}</h2>
        <form className="join" onSubmit={(event) => void join(event)}>
          <div className="field">
            <label htmlFor="room-code">{t('start.join.code')}</label>
            <input
              id="room-code"
              className="code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={HOUSE_CODE_LENGTH}
              placeholder="BCDF"
              value={code}
              onChange={(event) => {
                setCode(cleanCode(event.target.value))
              }}
            />
          </div>
          <button type="submit" className="button" disabled={busy}>
            {t('start.join.button')}
          </button>
        </form>
        {alert('join')}
      </section>

      <Link to="/samen" className="button">
        {t('start.local.title')}
      </Link>
      <Link to="/bot" className="button">
        {t('computer.title')}
      </Link>

      <p className="start-name">
        {name === '' ? (
          <Link to="/instellingen">{t('start.addName')}</Link>
        ) : (
          <>
            {t('start.playingAs', { name })} <Link to="/instellingen">{t('start.changeName')}</Link>
          </>
        )}
      </p>
      <p className="start-name">
        <Link to="/info">{t('info.open')}</Link>
      </p>
    </div>
  )
}
