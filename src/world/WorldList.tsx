import { useEffect, useRef } from 'react'
import { useText } from '../i18n/store.ts'
import { CHARACTER_NAMES, LEVEL_NAMES } from '../play/computer.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { countryName } from './countryNames.ts'
import { MineCountry } from './MineCountry.tsx'
import { START_NAMES } from './startNames.ts'
import type { Naming } from './useNaming.ts'
import type { CountryState } from './view.ts'

export interface ListRow {
  readonly code: CountryCode
  readonly state: CountryState
  /** Who has it, when somebody has chosen it to begin in. */
  readonly takenBy?: string
}

interface WorldListProps {
  mode: 'play' | 'choose'
  /** The countries to attack, easiest first; or, when choosing, all of them by name. */
  rows: readonly ListRow[]
  /** Your countries, by name. */
  mine: readonly CountryCode[]
  /**
   * What a row says about squires: "schildknaap van Frankrijk", "heeft schildknaap Polen", and for
   * one of yours "Je schildknaap". Not given in a world without any, so that the key has no entry.
   */
  squireNote?: ((code: CountryCode) => string | null) | undefined
  /** An easier world: no country plays hard, so the key has no entry for it (`playedLevel`). */
  easier?: boolean | undefined
  /** Other leaders' squires that have no row of their own, by name. */
  others?: readonly CountryCode[] | undefined
  /** Naming your countries squires from here; not given where nothing can be named. */
  squires?:
    | {
        readonly canName: (code: CountryCode) => boolean
        readonly naming: ReadonlyMap<CountryCode, Naming> | undefined
        readonly onName: (code: CountryCode) => void
      }
    | undefined
  onClose: () => void
  onAttack: (code: CountryCode) => void
  onChoose: (code: CountryCode) => void
}

/** A small square in the colour of a kind of country: the key of the map. */
function Swatch({
  holder,
  level,
  stripes,
  dots,
}: {
  holder?: 'me'
  level?: string
  stripes?: boolean
  dots?: boolean
}) {
  return (
    <span
      className="world-swatch"
      aria-hidden="true"
      data-holder={holder ?? 'bot'}
      data-level={level}
      data-stripes={stripes ? '' : undefined}
      data-dots={dots ? '' : undefined}
    />
  )
}

/**
 * Lijst: a sheet over the map with every country that can be attacked (or, when choosing, every
 * country), each with its level and character (when choosing, its start difficulty) and a button.
 * It is the way for the keyboard, a screen reader, and countries too small to tap. The sheet takes the focus when it opens;
 * the screen gives it back to the button that opened it.
 */
export function WorldList({
  mode,
  rows,
  mine,
  squireNote,
  easier,
  others = [],
  squires,
  onClose,
  onAttack,
  onChoose,
}: WorldListProps) {
  const t = useText()
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    sheet.current?.focus({ preventScroll: true })
  }, [])

  const choosing = mode === 'choose'
  // With a squire to name, or one just named, your countries are rows with a button; else columns.
  const naming =
    squires && mine.some((code) => squires.canName(code) || squires.naming?.has(code) === true)
      ? squires
      : undefined
  return (
    <div
      className="world-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-sheet-title"
      ref={sheet}
      tabIndex={-1}
    >
      <div className="world-sheet-head">
        <h2 id="world-sheet-title">
          {choosing ? t('world.list.all') : t('world.list.attack.title')}
        </h2>
        <button type="button" className="button world-sheet-close" onClick={onClose}>
          {t('world.list.close')}
        </button>
      </div>
      <p className="world-sheet-intro">
        {choosing
          ? t('world.list.allIntro')
          : rows.length === 0
            ? t('world.list.none')
            : t('world.list.attack.intro', { count: rows.length })}
      </p>

      <ul className="world-key" aria-label={t('world.list.key')}>
        {!choosing && (
          <li>
            <Swatch holder="me" />
            {t('world.key.own')}
          </li>
        )}
        {squireNote && (
          <li>
            <Swatch holder="me" dots />
            {t('world.squire.key')}
          </li>
        )}
        {!choosing && (
          <li>
            <Swatch stripes />
            {t('world.key.open')}
          </li>
        )}
        {(easier === true && !choosing
          ? (['easy', 'medium'] as const)
          : (['easy', 'medium', 'hard'] as const)
        ).map((level) => (
          <li key={level}>
            <Swatch level={level} />
            {t(choosing ? START_NAMES[level] : LEVEL_NAMES[level])}
          </li>
        ))}
        {choosing && (
          <li>
            <Swatch holder="me" />
            {t('world.key.taken')}
          </li>
        )}
      </ul>

      <ul className="world-rows">
        {rows.map(({ code, state, takenBy }) => {
          const name = countryName(t, code)
          const note = squireNote?.(code)
          return (
            <li key={code} className="world-row" data-level={state.start ?? state.level}>
              <span className="world-row-text">
                <span className="world-row-name">{name}</span>
                <span className="world-row-level">
                  {takenBy
                    ? t('world.card.takenBy', { name: takenBy })
                    : state.near
                      ? t('world.card.near', {
                          country: countryName(t, state.near.country),
                          name: state.near.name,
                        })
                      : state.start
                        ? t(START_NAMES[state.start])
                        : t('world.list.row', {
                            level: t(LEVEL_NAMES[state.level]),
                            character: t(CHARACTER_NAMES[state.character]),
                          })}
                </span>
                {note && <span className="world-row-level">{note}</span>}
              </span>
              <button
                type="button"
                className="button world-row-button"
                disabled={takenBy !== undefined}
                aria-disabled={state.near ? true : undefined}
                aria-label={
                  state.near
                    ? t('world.list.near', { country: name, name: state.near.name })
                    : choosing
                      ? t('world.card.start', { country: name })
                      : t('world.card.attack', { country: name })
                }
                onClick={() => {
                  if (state.near) return
                  if (choosing) onChoose(code)
                  else onAttack(code)
                }}
              >
                {choosing ? t('world.list.chooseButton') : t('world.list.attackButton')}
              </button>
            </li>
          )
        })}
      </ul>

      {!choosing && mine.length > 0 && (
        <>
          <h3 className="world-sheet-sub">{t('world.list.mine')}</h3>
          <ul className={naming ? 'world-rows' : 'world-mine'}>
            {mine.map((code) => {
              const note = squireNote?.(code)
              return naming ? (
                <MineCountry
                  key={code}
                  code={code}
                  note={note}
                  canName={naming.canName(code)}
                  naming={naming.naming?.get(code)}
                  onName={naming.onName}
                />
              ) : (
                <li key={code}>
                  {countryName(t, code)}
                  {note && <span className="world-row-level"> · {note}</span>}
                </li>
              )
            })}
          </ul>
        </>
      )}

      {others.length > 0 && (
        <>
          <h3 className="world-sheet-sub">{t('world.squire.listTitle')}</h3>
          <ul className="world-rows">
            {others.map((code) => (
              <li key={code} className="world-row">
                <span className="world-row-text">
                  <span className="world-row-name">{countryName(t, code)}</span>
                  <span className="world-row-level">{squireNote?.(code)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
