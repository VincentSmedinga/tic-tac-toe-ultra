import { useState } from 'react'
import { allowsTools, CLASSIC_FIELD, DEFAULT_PLAYERS, maxPlayers } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { useText } from '../i18n/store.ts'
import { SHAPES } from '../shapes/shapes.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { useScrollToTop } from '../online/scroll.ts'
import { FieldPicker } from './FieldPicker.tsx'
import { LocalPlay } from './LocalPlay.tsx'
import { getWho, setWho } from '../stats/playStyleRecord.ts'
import { PlayerCount } from './PlayerCount.tsx'
import { ShapePicker } from './ShapePicker.tsx'
import { ToolsChoice } from './ToolsChoice.tsx'
import { WhoAreYou } from './WhoAreYou.tsx'
import './Game.css'

/** The shapes of a game on one screen, in the order of the players: the first one starts. */
type Shapes = readonly ShapeId[]

/** Two players take turns on one screen: first they choose a shape each and the field, then they play. */
export function Game() {
  const [chosen, setChosen] = useState<{
    shapes: Shapes
    field: FieldSettings
    tools?: true
    /** The shape of the player whose play style this device keeps; none when nobody's. */
    recordAs?: ShapeId
  } | null>(null)
  if (!chosen) {
    return (
      <ChooseShapes
        onStart={(shapes, field, tools, recordAs) => {
          setChosen({
            shapes,
            field,
            ...(tools ? { tools } : {}),
            ...(recordAs ? { recordAs } : {}),
          })
        }}
      />
    )
  }
  return (
    <LocalPlay
      shapes={chosen.shapes}
      field={chosen.field}
      {...(chosen.tools ? { tools: chosen.tools } : {})}
      {...(chosen.recordAs ? { recordAs: chosen.recordAs } : {})}
      onChooseAgain={() => {
        setChosen(null)
      }}
    />
  )
}

/** The shapes that are ready for this many players: the first ones, for whoever doesn't care. */
function defaultShapes(count: number): ShapeId[] {
  return SHAPES.slice(0, count).map(({ id }) => id)
}

/** Everybody chooses a shape, the cross and the circle being ready for the first two players. */
function ChooseShapes({
  onStart,
}: {
  onStart: (shapes: Shapes, field: FieldSettings, tools?: true, recordAs?: ShapeId) => void
}) {
  const t = useText()
  const [shapes, setShapes] = useState<ShapeId[]>(defaultShapes(DEFAULT_PLAYERS))
  const [field, setField] = useState<FieldSettings>(CLASSIC_FIELD)
  const [tools, setTools] = useState(false)
  // Who of the players is this device's owner, as said last time; nobody until it was said.
  const [who, setWhoState] = useState<number | null>(() => {
    const said = getWho()
    return said !== null && /^\d+$/.test(said) ? Number(said) : null
  })
  const you = who !== null && who < shapes.length ? who : null
  // The page was scrolled to the button that leads to the board (or comes back from it).
  useScrollToTop('choose')

  // More players get the first shapes that are free, fewer players leave the last ones out.
  const setCount = (count: number) => {
    setShapes((current) => {
      if (count <= current.length) return current.slice(0, count)
      const free = SHAPES.map(({ id }) => id).filter((id) => !current.includes(id))
      return [...current, ...free.slice(0, count - current.length)]
    })
  }

  const max = maxPlayers(field)
  // A field that takes fewer players than are chosen leaves the last ones out.
  const changeField = (next: FieldSettings) => {
    setField(next)
    if (shapes.length > maxPlayers(next)) setCount(maxPlayers(next))
  }

  return (
    <section className="game choose-shapes" aria-label={t('play.chooseShapes')}>
      <PlayerCount id="local-player-count" value={shapes.length} max={max} onChange={setCount} />
      {shapes.map((shape, index) => (
        <ShapePicker
          key={index}
          label={t('play.playerChooses', { number: index + 1 })}
          value={shape}
          taken={Object.fromEntries(
            shapes.flatMap((other, otherIndex) =>
              otherIndex === index ? [] : [[other, t('play.takenBy', { number: otherIndex + 1 })]],
            ),
          )}
          onChange={(chosen) => {
            setShapes((current) => current.map((old, at) => (at === index ? chosen : old)))
          }}
        />
      ))}
      <FieldPicker value={field} onChange={changeField} />
      <ToolsChoice value={tools} field={field} onChange={setTools} />
      <WhoAreYou
        shapes={shapes}
        value={you}
        onChange={(next) => {
          setWhoState(next)
          setWho(next === null ? 'nobody' : String(next))
        }}
      />
      <button
        type="button"
        className="rematch"
        onClick={() => {
          const mine = you !== null ? shapes[you] : undefined
          onStart(shapes, field, tools && allowsTools(field) ? true : undefined, mine)
        }}
      >
        {t('play.start')}
      </button>
    </section>
  )
}
