import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Text } from '../i18n/types.ts'
import type { GameState } from '../../shared/game/index.ts'
import type { Attack, BattleAnswer, Helper, WorldView } from '../../shared/world-protocol.ts'
import { START_LIVES, playedMap } from '../../shared/world/rules.ts'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import type { BotPlayer, Bots } from '../play/computer.ts'
import { rowLabel } from '../play/field.ts'
import { LocalPlay } from '../play/LocalPlay.tsx'
import type { BattleOptions } from '../play/LocalPlay.tsx'
import { worldApi } from './api.ts'
import type { WorldApi, WorldFailure } from './api.ts'
import { countryName } from './countryNames.ts'
import { Hearts } from './Hearts.tsx'
import { SquireQuestion } from './SquireQuestion.tsx'
import { canName } from './squires.ts'
import { useFocusWhenAnswered } from './useFocusWhenAnswered.ts'
import { useNaming } from './useNaming.ts'
import { lastBattle, livesOf, worldOf } from './model.ts'
import { sortCountries, viewWorld } from './view.ts'
import type { LoadMap } from './loadMap.ts'
import { WorldEnd } from './WorldEnd.tsx'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import './Battle.css'
import '../play/Game.css'

interface BattleProps {
  /** The world as it is now, which has the player's place in it (`you`). */
  view: WorldView
  /** The attack the world allowed, with the bot that defends and the shapes. */
  attack: Attack
  token: string
  api?: WorldApi
  /** Where the bot thinks and how long it waits: other ones in a test or a story. */
  think: Bots['think']
  pause: Bots['pause']
  /** The world answered a battle: this is the world now. */
  onAnswer: (world: WorldView) => void
  /** Back to the map: with the world as the answer left it, or as it was when nothing was handed in. */
  onBack: () => void
  /** A new attack on the same country, after a draw. */
  onAgain: (country: string) => void
  /** A hand-in was started and didn't end well, so the map the page holds may be out of date: load it again. */
  onStale: () => void
  /** Gives the drawing of the world's map, for the end of a world you won. */
  load?: LoadMap
  /** The world no longer has this battle (it lapsed while the player was away): nothing can be handed in. */
  lapsed?: boolean
  /** The world is played together: a hand-in it refuses means that the battle lapsed. */
  together?: boolean
}

export type Saved =
  | { readonly kind: 'saving' }
  | { readonly kind: 'failed'; readonly error: WorldFailure }
  | { readonly kind: 'done'; readonly answer: BattleAnswer }

/**
 * A battle of a world: the game screen of "Tegen een bot" with the country as the bot. When the
 * game is over the moves are handed in, and nothing is said to be won or lost before the world has
 * answered. Leaving halfway hands in nothing, so the world doesn't change.
 */
export function Battle({
  view,
  attack,
  token,
  api = worldApi,
  think,
  pause,
  onAnswer,
  onBack,
  onAgain,
  onStale,
  load,
  lapsed = false,
  together = false,
}: BattleProps) {
  const t = useText()
  const [saved, setSaved] = useState<Saved | null>(null)
  // The game that is being handed in, kept for trying again.
  const game = useRef<GameState | null>(null)
  // The finished game, for the result: who made the line.
  const [finished, setFinished] = useState<GameState | null>(null)
  // Whether the world may differ from the map: a hand-in was started and it didn't end well. Even
  // a lost connection may have lost only the answer. A hand-in that is still going is neither.
  const unsure = useRef(false)
  // Whether the player has left the battle, so a hand-in that fails now has nobody to say so to.
  const left = useRef(false)

  const send = async (finished: GameState) => {
    setSaved({ kind: 'saving' })
    const answer = await api.handIn(view.id, token, attack.id, finished.moves)
    if (!answer.ok) {
      unsure.current = true
      setSaved({ kind: 'failed', error: answer.error })
      if (left.current) onStale()
      return
    }
    unsure.current = false
    setSaved({ kind: 'done', answer: answer.value })
    onAnswer(answer.value.world)
  }

  /** Every way out of the battle: back to the map, and to the world as it is when it may differ. */
  const leave = () => {
    left.current = true
    if (unsure.current) onStale()
    onBack()
  }

  // The question after a win, asked once: kept here, so that looking back doesn't ask it again.
  const [declined, setDeclined] = useState(false)
  const [naming, name] = useNaming(async (country) => {
    const answer = await api.nameSquire(view.id, token, country)
    if (answer.ok) onAnswer(answer.value)
    else if (answer.error !== 'network') unsure.current = true
    // `already`: an earlier try got through and only its answer was lost.
    return answer.ok || answer.error === 'already'
  }, 0)

  // The country that was just won and can be named, as the world answered the battle.
  const won =
    saved?.kind === 'done' && lastBattle(saved.answer.world)?.result === 'attacker'
      ? saved.answer.world
      : null
  const nameable =
    won !== null && canName(worldOf(won), won.you ?? '', attack.country) ? attack.country : null

  const field = useMemo(() => worldOf(view).field, [view])
  const bots: Bots = useMemo(() => {
    // A country plays with its level and its character: the defender, and each side's helper, which
    // plays on its side's shape (`helper`).
    const country = (shape: Attack['shapes'][number], who: Helper, helper: boolean): BotPlayer => {
      const name = countryName(t, who.country)
      return {
        shape,
        bot: { level: who.level, character: who.character },
        name,
        label: t('world.battle.opponent', {
          country: name,
          level: t(LEVEL_NAMES[who.level]),
          character: t(CHARACTER_NAMES[who.character]),
        }),
        detail: t('world.battle.how', {
          level: t(LEVEL_NAMES[who.level]),
          character: t(CHARACTER_NAMES[who.character]),
        }),
        ...(helper ? { helper: true as const } : {}),
      }
    }
    const { attacker, defender } = attack.helpers ?? {}
    return {
      players: [
        country(attack.shapes[1], attack.defender, false),
        ...(attacker ? [country(attack.shapes[0], attacker, true)] : []),
        ...(defender ? [country(attack.shapes[1], defender, true)] : []),
      ],
      think,
      pause,
    }
  }, [t, attack, think, pause])

  const battle: BattleOptions = {
    title: t('world.battle.title', { country: countryName(t, attack.country) }),
    lives: <Hearts left={livesOf(view)} />,
    onEnd: (over) => {
      game.current = over
      setFinished(over)
      void send(over)
    },
    onStop: leave,
    end: ({ replay }) => (
      <BattleEnd
        view={view}
        attack={attack}
        saved={saved}
        finished={finished}
        onRetry={() => {
          if (game.current) void send(game.current)
        }}
        onBack={leave}
        onAgain={onAgain}
        onReplay={replay}
        {...(load ? { load } : {})}
        {...(nameable === null
          ? {}
          : {
              question: (onAnswered: () => void) => (
                <SquireQuestion
                  country={nameable}
                  shape={attack.shapes[0]}
                  naming={naming.get(nameable)}
                  onName={name}
                  declined={declined}
                  onDecline={() => {
                    setDeclined(true)
                  }}
                  onAnswered={onAnswered}
                />
              ),
            })}
      />
    ),
  }

  // A hand-in that is going on or went through decides: the world drops a battle as it takes it in.
  const refused = saved?.kind === 'failed' && saved.error === 'no-battle' && together
  if (refused || (lapsed && saved?.kind !== 'saving' && saved?.kind !== 'done')) {
    return <BattleLapsed view={view} onBack={leave} />
  }

  return (
    <LocalPlay
      key={attack.id}
      shapes={attack.shapes}
      field={field}
      bots={bots}
      battle={battle}
      onChooseAgain={leave}
    />
  )
}

/** The world dropped the battle while its attacker was away: said at once, with the way back. */
export function BattleLapsed({ view, onBack }: { view: WorldView; onBack: () => void }) {
  const t = useText()
  return (
    <Result
      heading={t('world.battle.lapsed')}
      view={view}
      actions={
        <button type="button" className="rematch" onClick={onBack}>
          {t('world.result.toMap')}
        </button>
      }
    />
  )
}

export interface BattleEndProps {
  view: WorldView
  attack: Attack
  saved: Saved | null
  /** The game that was played, to say who made the line: a helper is named when it did. */
  finished?: GameState | null
  onRetry: () => void
  onBack: () => void
  onAgain: (country: string) => void
  onReplay: () => void
  load?: LoadMap
  /**
   * The question after a win, to make the country your squire. It calls back when it has been
   * answered and its buttons are gone.
   */
  question?: (onAnswered: () => void) => ReactNode
}

/** What stands below the finished game: it is being saved, it couldn't be, or how it ended. */
export function BattleEnd({
  view,
  attack,
  saved,
  finished,
  onRetry,
  onBack,
  onAgain,
  onReplay,
  load,
  question,
}: BattleEndProps) {
  const t = useText()
  const made = lineOf(t, attack, finished ?? null)
  if (saved === null || saved.kind === 'saving') {
    return (
      <p className="world-result-saving" role="status">
        {t('world.battle.saving')}
      </p>
    )
  }
  if (saved.kind === 'failed') {
    // The world is unreachable, which is worth another try; any other answer is a refusal.
    return (
      <div className="world-result" role="alert">
        <p>{saved.error === 'network' ? t('world.battle.saveFailed') : t('world.error.refused')}</p>
        <div className="game-actions">
          {saved.error === 'network' ? (
            <button type="button" className="rematch" onClick={onRetry}>
              {t('world.retry')}
            </button>
          ) : (
            <button type="button" className="rematch" onClick={onBack}>
              {t('world.result.toMap')}
            </button>
          )}
        </div>
      </div>
    )
  }
  const world = saved.answer.world
  if (world.endedAt !== null) {
    return <WorldEnd view={world} onLook={onBack} onReplay={onReplay} {...(load ? { load } : {})} />
  }
  const result = lastBattle(world)?.result
  if (result === 'attacker') {
    return (
      <Won
        view={world}
        country={attack.country}
        made={made}
        question={question}
        onBack={onBack}
        onReplay={onReplay}
      />
    )
  }
  if (result === 'defender') {
    return <Lost view={world} attack={attack} made={made} onBack={onBack} onReplay={onReplay} />
  }
  return (
    <Result
      heading={t('world.result.draw')}
      view={view}
      actions={
        <>
          <button
            type="button"
            className="rematch"
            onClick={() => {
              onAgain(attack.country)
            }}
          >
            {t('world.result.again')}
          </button>
          <button type="button" className="rematch rematch-quiet" onClick={onBack}>
            {t('world.result.toMap')}
          </button>
          <button type="button" className="rematch rematch-quiet" onClick={onReplay}>
            {t('world.result.replay')}
          </button>
        </>
      }
    />
  )
}

/** A result: said in a polite status, and the focus goes to it, as the end of a game does. */
function Result({
  heading,
  view,
  children,
  below,
  actions,
}: {
  heading: string
  view: WorldView
  children?: ReactNode
  /** What stands under the words and isn't read with them. */
  below?: ReactNode
  actions: ReactNode
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="world-result" data-lives={livesOf(view)}>
      <div role="status" aria-atomic="true">
        <h2 ref={title} tabIndex={-1}>
          {heading}
        </h2>
        {children}
      </div>
      {below}
      <div className="game-actions">{actions}</div>
    </div>
  )
}

/**
 * What says that a helper made the line: "Duitsland maakte de vijf op een rij."; nothing when the
 * line was a leader's, or there was no line.
 */
function lineOf(t: Text, attack: Attack, game: GameState | null): string | null {
  if (game?.moves.at(-1)?.helper !== true || game.status.kind !== 'won') return null
  const helper =
    game.status.winner === attack.shapes[0] ? attack.helpers?.attacker : attack.helpers?.defender
  if (!helper) return null
  return t('world.result.helperLine', {
    country: countryName(t, helper.country),
    row: rowLabel(t, game.config.winLength),
  })
}

interface ResultProps {
  view: WorldView
  onBack: () => void
  onReplay: () => void
}

/** The country is yours: how many you have now, and which countries you border now. */
function Won({
  view,
  country,
  made,
  question,
  onBack,
  onReplay,
}: ResultProps & {
  country: string
  made: string | null
  question?: BattleEndProps['question']
}) {
  const t = useText()
  const [back, onAnswered] = useFocusWhenAnswered()
  const format = useFormat()
  const map = useMemo(() => playedMap(view, WORLD_MAPS[view.map]), [view])
  const model = useMemo(() => viewWorld(worldOf(view), map, view.you ?? ''), [view, map])
  const borders = useMemo(
    () =>
      sortCountries(
        model.open,
        (code) => map.find((entry) => entry.code === code)?.level ?? 'easy',
        (code) => countryName(t, code),
        format.locale,
        true,
      ),
    [model, map, t, format.locale],
  )
  return (
    <Result
      heading={t('world.result.won', { country: countryName(t, country) })}
      view={view}
      below={question?.(onAnswered)}
      actions={
        <>
          <button type="button" ref={back} className="rematch" onClick={onBack}>
            {t('world.result.toMap')}
          </button>
          <button type="button" className="rematch rematch-quiet" onClick={onReplay}>
            {t('world.result.replay')}
          </button>
        </>
      }
    >
      {made !== null && <p>{made}</p>}
      <p>{t('world.result.count', { count: model.mine.length })}</p>
      {borders.length > 0 && (
        <p>
          {t('world.result.borders', {
            countries: format.list(borders.map((code) => countryName(t, code))),
          })}
        </p>
      )}
    </Result>
  )
}

/** The country wins: you lose a life and no country. */
function Lost({
  view,
  attack,
  made,
  onBack,
  onReplay,
}: ResultProps & { attack: Attack; made: string | null }) {
  const t = useText()
  const left = livesOf(view)
  return (
    <Result
      heading={t('world.result.lost', { country: countryName(t, attack.defender.country) })}
      view={view}
      actions={
        <>
          <button type="button" className="rematch" onClick={onBack}>
            {t('world.result.toMap')}
          </button>
          <button type="button" className="rematch rematch-quiet" onClick={onReplay}>
            {t('world.result.replay')}
          </button>
        </>
      }
    >
      {made !== null && <p>{made}</p>}
      <p className="world-result-lives">
        <Hearts left={left} />
        <span>{t('world.lives', { left, total: START_LIVES })}</span>
      </p>
      {attack.helpers?.attacker && (
        <p>
          {t('world.result.helperKeeps', {
            country: countryName(t, attack.helpers.attacker.country),
          })}
        </p>
      )}
    </Result>
  )
}
