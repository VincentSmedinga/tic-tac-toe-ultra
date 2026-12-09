import { useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { hasCharacters } from '../../shared/bots.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { useText } from '../i18n/store.ts'
import { BotRow } from '../play/BotList.tsx'
import { botName, CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { addHouseBot } from './invite-bots.ts'
import type { BotsFull, HouseBots } from './invite-bots.ts'

interface InviteBotsProps {
  bots: HouseBots
  onChange: (bots: HouseBots) => void
  field: FieldSettings
  /** The shapes of the people in the house, which no bot gets. */
  held: ReadonlySet<ShapeId>
  /** How many more bots can come. */
  more: number
  full: BotsFull
  /** The most players the field takes, the one who invites counted. */
  fieldMax: number
  /** The sentence under "+ Bot erbij". */
  noteRef?: RefObject<HTMLParagraphElement | null>
}

/**
 * "Bots" in "Een spel beginnen": a row per bot, as on the screen against bots, that unfolds one at a
 * time to its level, character and shape and "Weghalen"; under them "+ Bot erbij" with how many more
 * can come, or why none can. The form starts without bots, so every bot can go.
 */
export function InviteBots({
  bots,
  onChange,
  field,
  held,
  more,
  full,
  fieldMax,
  noteRef,
}: InviteBotsProps) {
  const t = useText()
  const noteId = useId()
  const [open, setOpen] = useState<number | null>(null)
  // What the polite status says after a bot is added.
  const [said, setSaid] = useState('')
  const rows = useRef(new Map<number, HTMLButtonElement>())
  const addButton = useRef<HTMLButtonElement>(null)
  const ownNote = useRef<HTMLParagraphElement>(null)
  const note = noteRef ?? ownNote
  const characters = hasCharacters(field)

  const add = () => {
    const next = addHouseBot(bots, held)
    const added = next.at(-1)
    if (!added) return
    flushSync(() => {
      onChange(next)
    })
    rows.current.get(added.id)?.focus()
    const name = botName(t, next.length - 1, next.length)
    const level = t(LEVEL_NAMES[added.level])
    setSaid(
      characters
        ? t('bots.added', { name, level, character: t(CHARACTER_NAMES[added.character]) })
        : t('bots.addedLevel', { name, level }),
    )
  }

  const remove = (id: number) => {
    const index = bots.findIndex((bot) => bot.id === id)
    const following = bots[index + 1]
    flushSync(() => {
      onChange(bots.filter((bot) => bot.id !== id))
      setOpen(null)
      setSaid('')
    })
    // The next row, or else the way to add one, or the sentence that says why there is none.
    const target = following ? rows.current.get(following.id) : addButton.current
    if (target && !target.disabled) target.focus()
    else note.current?.focus()
  }

  const why =
    full === 'bots'
      ? t('bots.most')
      : full === 'twelve'
        ? t('house.invite.twelve')
        : t('play.fieldMaxPlayers', { count: fieldMax })

  return (
    <fieldset className="field-picker bot-list house-invite-bots">
      <legend>{t('house.invite.bots')}</legend>
      {bots.length > 0 && (
        <ul className="bot-rows">
          {bots.map((seat, index) => (
            <BotRow
              key={seat.id}
              seat={seat}
              name={botName(t, index, bots.length)}
              field={field}
              // The shapes of the house and of the other bots are left out.
              without={[
                ...held,
                ...bots.filter((bot) => bot.id !== seat.id).map(({ shape }) => shape),
              ]}
              open={open === seat.id}
              attach={(element) => {
                if (element) rows.current.set(seat.id, element)
                else rows.current.delete(seat.id)
              }}
              onToggle={() => {
                setOpen(open === seat.id ? null : seat.id)
              }}
              onChange={(change) => {
                onChange(bots.map((bot) => (bot.id === seat.id ? { ...bot, ...change } : bot)))
              }}
              onRemove={() => {
                remove(seat.id)
              }}
            />
          ))}
        </ul>
      )}
      <div className="bot-add">
        <button
          ref={addButton}
          type="button"
          className="bot-add-button"
          disabled={full !== null}
          aria-describedby={noteId}
          onClick={add}
        >
          {t('bots.add')}
        </button>
        <p id={noteId} ref={note} className="bot-add-note" tabIndex={-1}>
          {full === null ? t('bots.more', { count: more }) : why}
        </p>
      </div>
      <p className="sr-only" role="status">
        {said}
      </p>
    </fieldset>
  )
}
