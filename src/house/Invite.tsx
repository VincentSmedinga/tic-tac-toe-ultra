import { useImperativeHandle, useRef, useState } from 'react'
import type { Ref, SyntheticEvent } from 'react'
import type { HouseClientMessage, HouseState } from '../../shared/house-protocol.ts'
import { MAX_BOTS } from '../../shared/bots.ts'
import { allowsTools, CLASSIC_FIELD, maxPlayers, PLAYER_LIMITS } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { DEFAULT_MAP } from '../../shared/protocol.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { DEFAULT_WORLD_FIELD, WORLD_PLAYERS, isWorldField } from '../../shared/world/rules.ts'
import { useText } from '../i18n/store.ts'
import { getRoomChoice } from '../online/identity.ts'
import { Link } from '../online/Link.tsx'
import { roomPath } from '../online/route.ts'
import { Choices } from '../play/Choices.tsx'
import { FieldPicker } from '../play/FieldPicker.tsx'
import { ToolsChoice } from '../play/ToolsChoice.tsx'
import { ToolsSaid } from '../play/ToolsSaid.tsx'
import { fieldLabel } from '../play/field.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { loadWorldMap } from '../world/loadMap.ts'
import type { LoadMap } from '../world/loadMap.ts'
import { EasierChoice } from '../world/EasierChoice.tsx'
import { MapPicker } from '../world/MapPicker.tsx'
import { withFreeShapes } from './invite-bots.ts'
import type { BotsFull, HouseBots } from './invite-bots.ts'
import { InviteBots } from './InviteBots.tsx'
import { nameOf } from './names.ts'

interface InviteProps {
  state: HouseState
  send: (message: HouseClientMessage) => void
}

interface InviteFormProps extends InviteProps {
  ref?: Ref<InviteHandle>
  /** The drawings of the maps on the tiles "Kaart"; the real ones are fetched. */
  loadMap?: LoadMap
}

/** What the list of people can ask of the form. */
export interface InviteHandle {
  /**
   * Ticks this person, unless the form is full, and takes you to their checkbox (to the title of
   * the form when it can't be ticked). Sends nothing.
   */
  pick: (id: string) => void
}

const checkboxId = (id: string) => `house-invite-person-${id}`

/** The words of the invitation, with as many bots as play along (one text per number). */
const BOTS_BODY = {
  1: 'house.invited.bodyBots.1',
  2: 'house.invited.bodyBots.2',
  3: 'house.invited.bodyBots.3',
  4: 'house.invited.bodyBots.4',
} as const

/**
 * Starting a game: choosing who plays among those who are free and have a shape, the bots that play
 * along, one game or a world with its map, and the field (as on the start screen), and inviting
 * them. Only for somebody who is free and has a shape.
 */
export function InviteForm({ state, send, ref, loadMap = loadWorldMap }: InviteFormProps) {
  const t = useText()
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [field, setField] = useState<FieldSettings>(() => getRoomChoice()?.field ?? CLASSIC_FIELD)
  // One game, or a world the invited play together: a world is never played on a small field.
  const [world, setWorld] = useState(false)
  // The eraser and the bomb: what the last room of this browser was made with.
  const [tools, setTools] = useState(() => getRoomChoice()?.tools === true)
  // The map of that world: Europa first, as in Nieuwe wereld (#181).
  const [map, setMap] = useState<MapId>(DEFAULT_MAP)
  const [easier, setEasier] = useState(false)
  // Bots play along in one game, never in a world (the countries are its bots).
  const [chosenBots, setBots] = useState<HouseBots>([])
  // Why "Nodig uit" sent nothing: nobody is ticked (with bots or without), or more than the field
  // (or a world) takes.
  const [problem, setProblem] = useState<'missing' | 'alone' | 'too-many' | null>(null)

  const free = state.members.filter(
    (member) => member.id !== state.you && member.status === 'free' && member.shape !== undefined,
  )
  // Somebody who was chosen and isn't free any more is left out.
  const people = chosen.filter((id) => free.some((member) => member.id === id))
  // The shapes of the house, which no bot gets: its people's and the bots' of its games, running or
  // between two rounds.
  // A bot whose shape somebody took meanwhile moves on.
  const held = new Set<ShapeId>([
    ...state.members.flatMap(({ shape }): ShapeId[] => (shape === undefined ? [] : [shape])),
    ...(state.games ?? []).flatMap((game) => game.bots ?? []),
    ...(state.between ?? []).flat(),
  ])
  const bots = world ? [] : withFreeShapes(chosenBots, held)
  // The one who invites plays too. People and bots chosen before a smaller field stay chosen.
  const fieldMax = maxPlayers(field)
  const most = world ? Math.min(fieldMax, WORLD_PLAYERS.max) : fieldMax
  const others = people.length + bots.length
  const full = others >= most - 1
  const moreBots = Math.max(0, Math.min(MAX_BOTS - bots.length, most - 1 - others))
  let botsFull: BotsFull = null
  if (moreBots === 0) {
    if (bots.length >= MAX_BOTS) botsFull = 'bots'
    else botsFull = fieldMax >= PLAYER_LIMITS.max ? 'twelve' : 'field'
  }
  const form = useRef<HTMLFormElement>(null)
  const title = useRef<HTMLHeadingElement>(null)

  useImperativeHandle(ref, () => ({
    pick(id) {
      const ticked = people.includes(id)
      if (!ticked && !full) {
        setProblem(null)
        setChosen([...people, id])
      }
      const box = ticked || !full ? document.getElementById(checkboxId(id)) : null
      const target = box ?? title.current
      form.current?.scrollIntoView({ block: 'start' })
      target?.focus({ preventScroll: true })
      // In a long list of people their checkbox can be further down than the screen is high.
      target?.scrollIntoView({ block: 'nearest' })
    },
  }))

  function invite(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (people.length === 0) {
      // The bots stay: whoever is invited next plays with them.
      setProblem(bots.length === 0 ? 'missing' : 'alone')
      return
    }
    if (others + 1 > most) {
      setProblem('too-many')
      return
    }
    send({
      type: 'invite',
      people,
      field,
      ...(world ? { world: true as const, map, ...(easier ? { easier: true as const } : {}) } : {}),
      ...(tools && !world && allowsTools(field) ? { tools: true as const } : {}),
      ...(bots.length === 0
        ? {}
        : { bots: bots.map(({ level, character, shape }) => ({ level, character, shape })) }),
    })
    setChosen([])
  }

  return (
    <form
      ref={form}
      className="house-invite"
      aria-labelledby="house-invite-title"
      onSubmit={invite}
    >
      <h3 id="house-invite-title" ref={title} tabIndex={-1}>
        {t('house.invite.title')}
      </h3>
      {free.length === 0 ? (
        <p>{t('house.invite.nobodyFree')}</p>
      ) : (
        <>
          <fieldset className="house-invite-people">
            <legend>{t('house.invite.who')}</legend>
            {free.map((member) => {
              const checked = people.includes(member.id)
              return (
                <label key={member.id} className="house-invite-person">
                  <input
                    id={checkboxId(member.id)}
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && full}
                    onChange={() => {
                      setProblem(null)
                      setChosen(
                        checked ? people.filter((id) => id !== member.id) : [...people, member.id],
                      )
                    }}
                  />
                  {member.shape && <ShapeIcon shape={member.shape} size={28} decorative />}
                  <span>{nameOf(t, member)}</span>
                </label>
              )
            })}
          </fieldset>
          {/* A world has no bots: the countries are its bots (#160). */}
          {!world && (
            <InviteBots
              bots={bots}
              onChange={(next) => {
                setProblem(null)
                setBots(next)
              }}
              field={field}
              held={held}
              more={moreBots}
              full={botsFull}
              fieldMax={fieldMax}
            />
          )}
          <Choices
            legend={t('world.mode.legend')}
            value={world ? 'world' : 'single'}
            choices={[
              { id: 'single', name: t('world.mode.single') },
              { id: 'world', name: t('world.mode.world') },
            ]}
            onChange={(mode) => {
              setProblem(null)
              setWorld(mode === 'world')
              // A world is played on 7 × 7 with five in a row when the field was a small one.
              if (mode === 'world' && !isWorldField(field)) setField(DEFAULT_WORLD_FIELD)
            }}
          />
          {world && <MapPicker value={map} onChange={setMap} load={loadMap} />}
          {world && <EasierChoice value={easier} onChange={setEasier} />}
          <FieldPicker
            value={field}
            onChange={(next) => {
              setProblem(null)
              setField(next)
            }}
            {...(world ? { allowed: isWorldField } : {})}
          />
          {!world && <ToolsChoice value={tools} field={field} onChange={setTools} />}
          {problem !== null && (
            <p className="message" role="alert">
              {problem === 'missing'
                ? t('house.invite.pickSomeone')
                : problem === 'alone'
                  ? t('house.invite.botsAlone')
                  : t(
                      world && maxPlayers(field) > WORLD_PLAYERS.max
                        ? 'play.worldMaxPlayers'
                        : 'play.fieldMaxPlayers',
                      { count: most },
                    )}
            </p>
          )}
          <button type="submit" className="button button-primary">
            {t('house.invite.button')}
          </button>
        </>
      )}
    </form>
  )
}

/**
 * The invitation this person is part of: invited and not answered yet, with "Speel mee" and "Nee,
 * dank je"; or waiting for the others, as the one who invited or after saying yes.
 */
export function InvitationCard({ state, send }: InviteProps) {
  const t = useText()
  const invitation = state.invitation
  if (!invitation) return null
  const mine = invitation.people.find((person) => person.id === state.you)
  const from = state.members.find((member) => member.id === invitation.from)
  const name = from ? nameOf(t, from) : t('player.someone')
  const field = fieldLabel(t, invitation.field)
  // An invitation from a house before maps (#182) names none: its world is in Europe.
  const map = t(`world.map.name.${invitation.map ?? DEFAULT_MAP}`)

  if (mine?.answer !== 'open') {
    return (
      <>
        <p className="house-waiting" role="status">
          {t(invitation.world === true ? 'house.waitingWorld' : 'house.waiting')}
        </p>
        {invitation.tools && <ToolsSaid />}
      </>
    )
  }

  return (
    <section className="choice choice-primary house-invited" aria-labelledby="house-invited-title">
      <h3 id="house-invited-title">
        {invitation.world === true
          ? t('house.invited.titleWorld', { name, map })
          : t('house.invited.title', { name })}
      </h3>
      <p>
        {invitation.world === true
          ? t('house.invited.bodyWorld', { map, field })
          : t(
              invitation.bots === undefined
                ? 'house.invited.body'
                : BOTS_BODY[invitation.bots as keyof typeof BOTS_BODY],
              { field },
            )}
      </p>
      {invitation.tools && <ToolsSaid />}
      <div className="actions">
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            send({ type: 'answer', yes: true })
          }}
        >
          {t('house.invited.yes')}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            send({ type: 'answer', yes: false })
          }}
        >
          {t('house.invited.no')}
        </button>
      </div>
    </section>
  )
}

/** The game this person is playing in a room of the house, for when they are back in the house. */
export function PlayingCard({ room }: { room: string }) {
  const t = useText()
  return (
    <section className="choice house-playing" aria-labelledby="house-playing-title">
      <h3 id="house-playing-title">{t('house.playing.title')}</h3>
      <Link to={roomPath(room)} className="button button-primary">
        {t('house.playing.link')}
      </Link>
    </section>
  )
}
