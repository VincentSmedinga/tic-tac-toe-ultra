import { useRef, useState } from 'react'
import { useText } from '../i18n/store.ts'
import { getBotMode, setBotMode } from '../online/identity.ts'
import type { BotMode } from '../online/identity.ts'
import { useScrollToTop } from '../online/scroll.ts'
import { WorldSetup } from '../world/WorldSetup.tsx'
import type { WorldSetupProps } from '../world/WorldSetup.tsx'
import { BotList } from './BotList.tsx'
import { botRoom, changeBot, FIRST_CHOICE, takeShape, turnOrder } from './bots.ts'
import type { BotsChoice } from './bots.ts'
import { Choices } from './Choices.tsx'
import { botPause, hasCharacters } from '../../shared/bots.ts'
import { allowsTools } from '../../shared/room.ts'
import { takeWantedBot } from '../stats/playStyleRecord.ts'
import { botName, opponentLabel } from './computer.ts'
import type { Bots } from './computer.ts'
import { FieldPicker } from './FieldPicker.tsx'
import { LocalPlay } from './LocalPlay.tsx'
import { ShapePicker } from './ShapePicker.tsx'
import { thinkOffThread } from './think.ts'
import { ToolsChoice } from './ToolsChoice.tsx'
import './Game.css'
import '../online/Online.css'

interface ComputerGameProps {
  /** Where the bots think and how long they wait: other ones in a test or a story. */
  think?: Bots['think']
  pause?: Bots['pause']
  /** The choices to begin with: a story shows a list of several bots. */
  initial?: BotsChoice
  /** One game or a world, when it is not the one this device chose last. */
  mode?: BotMode
  /** What the world's part of the screen asks the server, and the map it draws. */
  world?: WorldSetupProps
}

/** One player against one to four bots on this screen: first the choices, then the game. */
export function ComputerGame({
  think = thinkOffThread,
  pause = botPause,
  initial = FIRST_CHOICE,
  mode: first,
  world,
}: ComputerGameProps) {
  const t = useText()
  // The card "Zo speel jij" asks for a bot that plays like the player: the first bot of the list.
  const [choice, setChoice] = useState<BotsChoice>(() => {
    const wanted = takeWantedBot()
    const first = initial.bots[0]
    return wanted && first ? changeBot(initial, first.id, wanted) : initial
  })
  // What this screen is for is remembered on this device, as the choices of a room are.
  const [mode, setMode] = useState<BotMode>(() => first ?? getBotMode())
  const [playing, setPlaying] = useState(false)
  if (!playing) {
    return (
      <ComputerSetup
        mode={mode}
        onMode={(next) => {
          setBotMode(next)
          setMode(next)
        }}
        {...(world ? { world } : {})}
        value={choice}
        onChange={setChoice}
        onStart={() => {
          setPlaying(true)
        }}
      />
    )
  }
  const { field, bots } = choice
  const tools = choice.tools === true && allowsTools(field)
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
      {...(tools ? { tools } : {})}
      bots={{ players, think, pause }}
      recordAs={choice.yours}
      onChooseAgain={() => {
        setPlaying(false)
      }}
    />
  )
}

/** The field, who plays (you and the bots, each with its level, character and shape), who starts and your shape. */
function ComputerSetup({
  mode,
  onMode,
  world = {},
  value,
  onChange,
  onStart,
}: {
  mode: BotMode
  onMode: (mode: BotMode) => void
  world?: WorldSetupProps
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
      <Choices
        legend={t('world.mode.legend')}
        value={mode}
        choices={[
          { id: 'single', name: t('world.mode.single') },
          { id: 'world', name: t('world.mode.world') },
        ]}
        onChange={onMode}
      />
      {mode === 'world' ? (
        <WorldSetup {...world} />
      ) : (
        <>
          <FieldPicker
            value={value.field}
            onChange={(field) => {
              change({ field })
            }}
          />
          <ToolsChoice
            value={value.tools === true}
            field={value.field}
            onChange={(tools) => {
              change({ tools })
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
        </>
      )}
    </section>
  )
}
