import { useRef } from 'react'
import { useFormat } from '../i18n/format.ts'
import { useText } from '../i18n/store.ts'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import { fieldLabel } from '../play/field.ts'
import type { FieldSettings } from '../../shared/room.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { StartDifficulty } from '../../shared/world/start.ts'
import { COUNTRY_SHAPES } from '../../shared/world/shapes.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { countryName } from './countryNames.ts'
import { START_NAMES } from './startNames.ts'
import type { CountryState } from './view.ts'
import type { PlainKey } from '../i18n/types.ts'
import './Advice.css'

const HINTS = {
  balanced: 'computer.character.balanced.hint',
  defender: 'computer.character.defender.hint',
  attacker: 'computer.character.attacker.hint',
  wild: 'computer.character.wild.hint',
  builder: 'computer.character.builder.hint',
} as const satisfies Record<CountryState['character'], PlainKey>

/** What the card of a chosen country says and offers. */
export type CardInfo =
  /** A country you can attack: which of yours it borders, and the button. */
  | { readonly kind: 'attack'; readonly borders: readonly CountryCode[] }
  /** One of yours. */
  | { readonly kind: 'own' }
  /** A country you don't border yet: the one to conquer first, when there is one. */
  | { readonly kind: 'far'; readonly first: CountryCode | null }
  /** Another player's country, or one that can't be attacked now. */
  | { readonly kind: 'held'; readonly by: string | null }
  /** A battle is going on that keeps it from being attacked: who plays, against which country. */
  | { readonly kind: 'busy'; readonly by: string; readonly against: CountryCode }
  /** Its player isn't there: their countries are locked until they are back. */
  | { readonly kind: 'locked'; readonly by: string }
  /** When choosing where to begin: how hard a start it is, its neighbours, and the button. */
  | ({ readonly kind: 'start' } & StartInfo)
  /** When choosing where to begin: somebody else has it. */
  | ({ readonly kind: 'taken'; readonly by: string } & StartInfo)
  /** When choosing where to begin: it borders the country of another player, so nobody begins here. */
  | ({
      readonly kind: 'near'
      readonly country: CountryCode
      readonly by: string
    } & StartInfo)

/** What the card says of a country as a place to begin. */
interface StartInfo {
  readonly difficulty: StartDifficulty
  readonly neighbours: readonly CountryCode[]
  /** How many of the neighbours have the level `easy`. */
  readonly easy: number
}

interface WorldCardProps {
  code: CountryCode
  state: CountryState
  info: CardInfo
  field: FieldSettings
  /** The card is put away (the cross of the card). */
  onClose: () => void
  onAttack: (code: CountryCode) => void
  onStart: (code: CountryCode) => void
  /** The player who holds it, in a world played together: "België, van Sanne". */
  owner?: string | undefined
  /** What the card says about squires (`SquireCard`), under how the country plays. */
  squire?: React.ReactNode
  /** Attacking has to wait (no connection, or an attack of yours waits for an answer). */
  waiting?: boolean
  /** Called with the button when a country is chosen by keyboard, which gets the focus. */
  actionRef?: React.RefObject<HTMLButtonElement | null>
  /** The advice names this country: how sure the win is, and how many countries it opens. */
  advice?: { readonly level: 'easy' | 'medium'; readonly count: number } | undefined
  /** What stands above the button of a country you can attack: who goes with you (`SquireRow`). */
  row?: React.ReactNode
}

/**
 * The card of the chosen country: its full name, how it plays (when choosing where to begin: how
 * hard a start it is, and its neighbours), what it borders and the button that attacks it or
 * begins in it. It is in a live region, so a screen reader reads it when a
 * country is chosen.
 */
export function WorldCard({
  code,
  state,
  info,
  field,
  onClose,
  onAttack,
  onStart,
  owner,
  squire,
  waiting = false,
  actionRef,
  advice,
  row,
}: WorldCardProps) {
  const t = useText()
  const format = useFormat()
  const shapeNames = useShapeNames()
  const own = useRef<HTMLButtonElement>(null)
  const name = countryName(t, code)
  const names = (codes: readonly CountryCode[]) => format.list(codes.map((c) => countryName(t, c)))
  const level = t(LEVEL_NAMES[state.level])
  const character = t(CHARACTER_NAMES[state.character])
  const play =
    info.kind === 'attack' || info.kind === 'far' || info.kind === 'held' || info.kind === 'busy'
  const buttonRef = actionRef ?? own
  // A bot plays with the shapes of the bot country that holds the country: its own, or the one that took it.
  const shapes =
    play && state.holder.kind === 'bot' ? COUNTRY_SHAPES[state.holder.country] : undefined

  return (
    <section className="world-card" aria-label={t('world.card.label')} data-kind={info.kind}>
      <button
        type="button"
        className="world-card-close"
        aria-label={t('world.card.close')}
        onClick={onClose}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <h3 className="world-card-name">
        {owner === undefined ? name : t('world.card.of', { country: name, name: owner })}
      </h3>
      {info.kind === 'own' && <p>{t('world.card.own')}</p>}
      {play && (
        <p className="world-card-level">
          {t('world.card.level', { level, character, hint: t(HINTS[state.character]) })}
        </p>
      )}
      {advice && info.kind === 'attack' && (
        <p className="world-card-advice">
          {t(advice.level === 'easy' ? 'world.advice.easy' : 'world.advice.medium')}
          {advice.count > 0 && ` ${t('world.advice.opens', { count: advice.count })}`}
        </p>
      )}
      {shapes && (
        <div className="world-card-shapes">
          <p className="world-card-shape">
            <ShapeIcon shape={shapes[0]} size={40} decorative />
            <span>{t('world.card.shape.first', { shape: shapeNames.name(shapes[0]) })}</span>
          </p>
          <p className="world-card-shape world-card-shape-second">
            <ShapeIcon shape={shapes[1]} size={28} decorative />
            <span>{t('world.card.shape.second', { shape: shapeNames.name(shapes[1]) })}</span>
          </p>
          <p className="world-card-shape-hint">
            {t('world.card.shape.hint', {
              first: shapeNames.name(shapes[0]),
              second: shapeNames.name(shapes[1]),
            })}
          </p>
        </div>
      )}
      {info.kind === 'locked' && (
        <p className="world-card-level">{t('world.list.row', { level, character })}</p>
      )}
      {(info.kind === 'start' || info.kind === 'taken' || info.kind === 'near') && (
        <>
          {/* Not how its bot plays: you play your own country yourself. */}
          <p className="world-card-level">{t(START_NAMES[info.difficulty])}</p>
          <p>
            {info.easy > 0
              ? t('world.start.neighbours.some', {
                  count: info.neighbours.length,
                  easy: info.easy,
                })
              : t('world.start.neighbours.none', { count: info.neighbours.length })}
          </p>
        </>
      )}
      {squire}
      {info.kind === 'attack' && (
        <>
          <p>
            {t('world.card.borders', {
              countries: names(info.borders),
              field: fieldLabel(t, field),
            })}
          </p>
          {row}
          <button
            type="button"
            ref={buttonRef}
            className="button button-primary world-card-action"
            aria-disabled={waiting || undefined}
            aria-describedby={waiting ? 'world-card-wait' : undefined}
            onClick={() => {
              if (!waiting) onAttack(code)
            }}
          >
            {t('world.card.attack', { country: name })}
          </button>
          {waiting && <p id="world-card-wait">{t('world.card.wait')}</p>}
        </>
      )}
      {info.kind === 'busy' && (
        <>
          <p id="world-card-busy">
            {t('world.card.busy', { name: info.by, country: countryName(t, info.against) })}
          </p>
          <button
            type="button"
            ref={buttonRef}
            className="button button-primary world-card-action"
            aria-disabled="true"
            aria-describedby="world-card-busy"
          >
            {t('world.card.attack', { country: name })}
          </button>
        </>
      )}
      {info.kind === 'locked' && <p>{t('world.card.locked', { name: info.by })}</p>}
      {info.kind === 'far' && (
        <p>
          {info.first
            ? t('world.card.notNeighbour', { country: name, first: countryName(t, info.first) })
            : t('world.card.notNeighbourOnly', { country: name })}
        </p>
      )}
      {info.kind === 'held' && (
        <p>
          {info.by && owner === undefined
            ? t('world.card.ownedBy', { name: info.by })
            : t('world.card.noAttack')}
        </p>
      )}
      {info.kind === 'start' && (
        <>
          <p>{t('world.card.neighbours', { countries: names(info.neighbours) })}</p>
          <button
            type="button"
            ref={buttonRef}
            className="button button-primary world-card-action"
            onClick={() => {
              onStart(code)
            }}
          >
            {t('world.card.start', { country: name })}
          </button>
        </>
      )}
      {info.kind === 'taken' && (
        <>
          <p>{t('world.card.neighbours', { countries: names(info.neighbours) })}</p>
          <p>{t('world.card.takenBy', { name: info.by })}</p>
        </>
      )}
      {info.kind === 'near' && (
        <>
          <p>{t('world.card.neighbours', { countries: names(info.neighbours) })}</p>
          <p role="note">
            {t('world.card.near', { country: countryName(t, info.country), name: info.by })}
          </p>
        </>
      )}
    </section>
  )
}
