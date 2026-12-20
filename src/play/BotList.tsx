import { useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { BOT_CHARACTERS, BOT_LEVELS } from '../../shared/game/index.ts'
import type { BotCharacter, BotLevel } from '../../shared/game/index.ts'
import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import { useShapeNames } from '../shapes/names.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import { addBot, botRoom, changeBot, removeBot } from './bots.ts'
import type { BotSeat, BotsChoice } from './bots.ts'
import { Choices } from './Choices.tsx'
import { hasCharacters } from '../../shared/bots.ts'
import { botName, CHARACTER_NAMES, LEVEL_NAMES } from './computer.ts'
import { isClassic } from './field.ts'
import { ShapePicker } from './ShapePicker.tsx'
import type { FieldSettings } from '../../shared/room.ts'
import './BotList.css'

const LEVEL_HINTS: Readonly<Record<BotLevel, PlainKey>> = {
  easy: 'computer.level.easy.hint',
  medium: 'computer.level.medium.hint',
  hard: 'computer.level.hard.hint',
}

const CHARACTER_HINTS: Readonly<Record<BotCharacter, PlainKey>> = {
  balanced: 'computer.character.balanced.hint',
  defender: 'computer.character.defender.hint',
  attacker: 'computer.character.attacker.hint',
  wild: 'computer.character.wild.hint',
  builder: 'computer.character.builder.hint',
}

interface BotListProps {
  value: BotsChoice
  onChange: (value: BotsChoice) => void
  /** The sentence under "+ Bot erbij", which Start gives the focus when the bots don't fit. */
  noteRef?: RefObject<HTMLParagraphElement | null>
}

/**
 * "Wie speelt er mee?": you, and one row per bot that unfolds to its level, character and shape,
 * one row at a time, as a person's row in the house does. Under the list "+ Bot erbij", with how
 * many more can come or why none can.
 */
export function BotList({ value, onChange, noteRef }: BotListProps) {
  const t = useText()
  const noteId = useId()
  const [open, setOpen] = useState<number | null>(null)
  // What the polite status says after a bot is added.
  const [said, setSaid] = useState('')
  const rows = useRef(new Map<number, HTMLButtonElement>())
  const addButton = useRef<HTMLButtonElement>(null)
  const ownNote = useRef<HTMLParagraphElement>(null)
  const note = noteRef ?? ownNote
  const { bots } = value
  const room = botRoom(value)
  const characters = hasCharacters(value.field)

  const add = () => {
    const next = addBot(value)
    const added = next.bots.at(-1)
    if (!added) return
    flushSync(() => {
      onChange(next)
    })
    rows.current.get(added.id)?.focus()
    const name = botName(t, next.bots.length - 1, next.bots.length)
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
      onChange(removeBot(value, id))
      setOpen(null)
      setSaid('')
    })
    // The next row, or else the way to add one, or the sentence that says why there is none.
    const target = following ? rows.current.get(following.id) : addButton.current
    if (target && !target.disabled) target.focus()
    else note.current?.focus()
  }

  const full =
    room.full === 'bots' ? t('bots.most') : t('play.fieldMaxPlayers', { count: room.fieldMax })

  return (
    <fieldset className="field-picker bot-list">
      <legend>{t('bots.who')}</legend>
      <ul className="bot-rows">
        <li className="bot-you">
          <ShapeIcon shape={value.yours} size={32} decorative />
          <span className="bot-row-name">{t('computer.you')}</span>
        </li>
        {bots.map((seat, index) => (
          <BotRow
            key={seat.id}
            seat={seat}
            name={botName(t, index, bots.length)}
            field={value.field}
            // The shapes of you and the other bots are left out.
            without={[
              value.yours,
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
              onChange(changeBot(value, seat.id, change))
            }}
            onRemove={
              bots.length > 1
                ? () => {
                    remove(seat.id)
                  }
                : undefined
            }
          />
        ))}
      </ul>
      <div className="bot-add">
        <button
          ref={addButton}
          type="button"
          className="bot-add-button"
          disabled={room.full !== null}
          aria-describedby={noteId}
          onClick={add}
        >
          {t('bots.add')}
        </button>
        <p id={noteId} ref={note} className="bot-add-note" tabIndex={-1}>
          {room.full === null ? t('bots.more', { count: room.more }) : full}
        </p>
      </div>
      <p className="sr-only" role="status">
        {said}
      </p>
    </fieldset>
  )
}

/** How one bot plays, and with which shape. */
type BotSettings = Pick<BotSeat, 'shape' | 'level' | 'character'>

interface BotRowProps {
  seat: BotSettings
  name: string
  field: FieldSettings
  /** The shapes its picker leaves out: those of the others. */
  without: readonly ShapeId[]
  open: boolean
  attach: (element: HTMLButtonElement | null) => void
  onToggle: () => void
  onChange: (change: Partial<BotSettings>) => void
  /** Missing for the last bot, which can't go. */
  onRemove: (() => void) | undefined
  /** A list item in a list of bots, or a part of the seats of a room. */
  as?: 'li' | 'div'
}

/**
 * One bot: its shape, its name and how it plays, and when open, the choices for it. The screen
 * against bots and the seats of a room both have it.
 */
export function BotRow({
  seat,
  name,
  field,
  without,
  open,
  attach,
  onToggle,
  onChange,
  onRemove,
  as: Row = 'li',
}: BotRowProps) {
  const t = useText()
  const shapes = useShapeNames()
  const spokenId = useId()
  const panelId = useId()
  const shapeId = useId()
  const [choosingShape, setChoosingShape] = useState(false)
  const characters = hasCharacters(field)
  const level = t(LEVEL_NAMES[seat.level])
  const character = t(CHARACTER_NAMES[seat.character])

  return (
    <Row className="bot-row" data-open={open || undefined}>
      <button
        ref={attach}
        type="button"
        className="bot-row-button"
        aria-label={t('bots.setUp', { name })}
        aria-describedby={spokenId}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
      >
        <ShapeIcon shape={seat.shape} size={32} decorative />
        <span className="bot-row-text">
          <span className="bot-row-name">{name}</span>
          <span className="bot-row-summary">
            {characters ? t('bots.summary', { level, character }) : level}
          </span>
        </span>
        <svg className="bot-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M5 9l7 7 7-7" />
        </svg>
      </button>
      <span id={spokenId} hidden>
        {characters ? t('bots.spoken', { level, character }) : level}
      </span>
      {open && (
        <div className="bot-row-panel" id={panelId}>
          <div className="bot-row-choices">
            <Choices
              legend={t('computer.level')}
              value={seat.level}
              choices={BOT_LEVELS.map((id) => ({
                id,
                name: t(LEVEL_NAMES[id]),
                // On the classic field the hard level solves every position: say so.
                hint: t(
                  id === 'hard' && isClassic(field)
                    ? 'computer.level.hard.classic'
                    : LEVEL_HINTS[id],
                ),
              }))}
              onChange={(next) => {
                onChange({ level: next })
              }}
            />
            {characters ? (
              <Choices
                legend={t('computer.character')}
                value={seat.character}
                choices={BOT_CHARACTERS.map((id) => ({
                  id,
                  name: t(CHARACTER_NAMES[id]),
                  hint: t(CHARACTER_HINTS[id]),
                }))}
                onChange={(next) => {
                  onChange({ character: next })
                }}
              />
            ) : (
              <p className="field-tip">{t('computer.character.bigger')}</p>
            )}
          </div>
          <div className="bot-row-actions">
            <button
              type="button"
              className="adjust"
              aria-expanded={choosingShape}
              aria-controls={choosingShape ? shapeId : undefined}
              onClick={() => {
                setChoosingShape(!choosingShape)
              }}
            >
              {t('bots.itsShape', { shape: shapes.name(seat.shape) })} · {t('start.create.adjust')}
            </button>
            {onRemove && (
              <button type="button" className="button" onClick={onRemove}>
                {t('bots.remove')}
              </button>
            )}
          </div>
          {choosingShape && (
            <div id={shapeId}>
              <ShapePicker
                label={t('bots.shape.choose', { name })}
                value={seat.shape}
                without={without}
                onChange={(shape) => {
                  onChange({ shape })
                }}
              />
            </div>
          )}
        </div>
      )}
    </Row>
  )
}
