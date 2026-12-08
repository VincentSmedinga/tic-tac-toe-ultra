import { useRef, useState } from 'react'
import { useText } from '../i18n/store.ts'
import { useScrollToTop } from '../online/scroll.ts'
import { BotList } from './BotList.tsx'
import { botRoom, FIRST_CHOICE, takeShape, turnOrder } from './bots.ts'
import type { BotsChoice } from './bots.ts'
import { Choices } from './Choices.tsx'
import { botPause, hasCharacters } from '../../shared/bots.ts'
import { botName, opponentLabel } from './computer.ts'
import type { Bots } from './computer.ts'
import { FieldPicker } from './FieldPicker.tsx'
import { LocalPlay } from './LocalPlay.tsx'
import { ShapePicker } from './ShapePicker.tsx'
import { thinkOffThread } from './think.ts'
import './Game.css'
import '../online/Online.css'

interface ComputerGameProps {
  /** Where the bots think and how long they wait: other ones in a test or a story. */
  think?: Bots['think']
  pause?: Bots['pause']
  /** The choices to begin with: a story shows a list of several bots. */
  initial?: BotsChoice
}

/** One player against one to four bots on this screen: first the choices, then the game. */
export function ComputerGame({
  think = thinkOffThread,
  pause = botPause,
  initial = FIRST_CHOICE,
}: ComputerGameProps) {
  const t = useText()
  const [choice, setChoice] = useState<BotsChoice>(initial)
  const [playing, setPlaying] = useState(false)
  if (!playing) {
    return (
      <ComputerSetup
        value={choice}
        onChange={setChoice}
        onStart={() => {
          setPlaying(true)
        }}
      />
    )
  }
  const { field, bots } = choice
  const players = bots.map((seat, index) => {
    // On a field without a choice of character a bot is an even-handed one.
    const bot = {
      level: seat.level,
      character: hasCharacters(field) ? seat.character : ('balanced' as const),
    }
    const name = botName(t, index, bots.length)
    return { shape: seat.shape, bot, name, label: opponentLabel(t, name, bot, field) }
  })
  return (
    <LocalPlay
      shapes={turnOrder(choice)}
      field={field}
      bots={{ players, think, pause }}
      onChooseAgain={() => {
        setPlaying(false)
      }}
    />
  )
}

/** The field, who plays (you and the bots, each with its level, character and shape), who starts and your shape. */
function ComputerSetup({
  value,
  onChange,
  onStart,
}: {
  value: BotsChoice
  onChange: (value: BotsChoice) => void
  onStart: () => void
}) {
  const t = useText()
  const note = useRef<HTMLParagraphElement>(null)
  useScrollToTop('choose')
  const change = (next: Partial<BotsChoice>) => {
    onChange({ ...value, ...next })
  }

  return (
    <section className="game choose-shapes choose-bots" aria-label={t('computer.title')}>
      <FieldPicker
        value={value.field}
        onChange={(field) => {
          change({ field })
        }}
      />
      <BotList value={value} onChange={onChange} noteRef={note} />
      <Choices
        legend={t('computer.starts')}
        value={value.starts}
        choices={[
          { id: 'you', name: t('computer.starts.you') },
          { id: 'bots', name: botName(t, 0, value.bots.length) },
        ]}
        onChange={(starts) => {
          change({ starts })
        }}
      />
      <ShapePicker
        label={t('room.pickShape')}
        value={value.yours}
        onChange={(yours) => {
          // A bot gives way when you take its shape.
          onChange(takeShape(value, yours))
        }}
      />
      <button
        type="button"
        className="rematch"
        onClick={() => {
          // More bots than the field takes: the sentence that says so, not the game.
          if (botRoom(value).tooMany) note.current?.focus()
          else onStart()
        }}
      >
        {t('play.start')}
      </button>
    </section>
  )
}
