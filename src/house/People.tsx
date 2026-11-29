import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { HouseClientMessage, HouseMember, HouseState } from '../../shared/house-protocol.ts'
import { useText } from '../i18n/store.ts'
import type { PlainKey } from '../i18n/types.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { nameOf } from './names.ts'

interface PeopleProps {
  state: HouseState
  send: (message: HouseClientMessage) => void
  /** Ticks this person in "Een spel beginnen" and takes you there. */
  onInvite: (id: string) => void
}

/**
 * "Wie er is": everybody in the house. Somebody else who is free is a row that unfolds to what you
 * can do with them, one row at a time: inviting them, when you both can play, or taking them out of
 * the house.
 */
export function People({ state, send, onInvite }: PeopleProps) {
  const t = useText()
  const heading = useRef<HTMLHeadingElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const mine = state.members.find((member) => member.id === state.you)
  const hasActions = (member: HouseMember) => member.id !== state.you && member.status === 'free'

  // A row closes by itself when its person leaves or stops being free, and stays closed after that.
  if (open !== null && !state.members.some((member) => member.id === open && hasActions(member))) {
    setOpen(null)
  }

  return (
    <section className="house-people" aria-labelledby="house-people-title">
      <h3 id="house-people-title" ref={heading} tabIndex={-1}>
        {t('house.people')}
      </h3>
      <ul className="players">
        {state.members.map((member) => {
          if (!hasActions(member)) {
            return <Person key={member.id} member={member} state={state} />
          }
          const canInvite =
            mine?.status === 'free' && mine.shape !== undefined && member.shape !== undefined
          return (
            <Person
              key={member.id}
              member={member}
              state={state}
              actions={{
                open: open === member.id,
                toggle: () => {
                  setOpen(open === member.id ? null : member.id)
                },
                invite: canInvite
                  ? () => {
                      // The row closes first, so that the form is where the page scrolls to.
                      flushSync(() => {
                        setOpen(null)
                      })
                      onInvite(member.id)
                    }
                  : undefined,
                remove: () => {
                  send({ type: 'remove', id: member.id })
                  setOpen(null)
                  heading.current?.focus()
                },
              }}
            />
          )
        })}
      </ul>
      {state.members.length < 2 && <p>{t('house.alone')}</p>}
    </section>
  )
}

const STATUS: Record<HouseMember['status'], PlainKey> = {
  free: 'house.person.free',
  inviting: 'house.person.inviting',
  invited: 'house.person.invited',
  playing: 'house.person.playing',
  watching: 'house.person.watching',
}

/** What can be done with somebody: the row that unfolds, and its buttons. */
interface Actions {
  open: boolean
  toggle: () => void
  /** Missing when you or they can't be in an invitation now. */
  invite: (() => void) | undefined
  remove: () => void
}

/**
 * One person in the house: their shape, their name, and what they are doing. Somebody invited
 * together with you shows how they answered instead.
 */
function Person({
  member,
  state,
  actions,
}: {
  member: HouseMember
  state: HouseState
  actions?: Actions
}) {
  const t = useText()
  const textId = useId()
  const actionsId = useId()
  const you = member.id === state.you
  const answer = you ? undefined : answerNote(member, state)
  // What else there is to say, in a row: the dash is punctuation, every word comes from the dictionary.
  const notes = [
    you && t('player.you'),
    member.shape === undefined && t('player.choosing'),
    answer === undefined ? t(STATUS[member.status]) : t(answer),
  ].filter(Boolean)
  const content = (
    <>
      {member.shape ? (
        <ShapeIcon shape={member.shape} size={32} decorative />
      ) : (
        <span className="shape-blank" aria-hidden="true" />
      )}
      <span id={textId}>{[nameOf(t, member), ...notes].join(' – ')}</span>
    </>
  )

  if (!actions) {
    return (
      <li className="player" {...(you ? { 'data-you': '' } : {})}>
        {content}
      </li>
    )
  }

  return (
    <li className="player house-person">
      <button
        type="button"
        className="house-person-row"
        aria-label={t('house.person.actions', { name: nameOf(t, member) })}
        aria-describedby={textId}
        aria-expanded={actions.open}
        aria-controls={actions.open ? actionsId : undefined}
        onClick={actions.toggle}
      >
        {content}
        <svg className="house-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M5 9l7 7 7-7" />
        </svg>
      </button>
      {actions.open && (
        <div className="house-person-actions" id={actionsId}>
          {actions.invite && (
            <button type="button" className="button button-primary" onClick={actions.invite}>
              {t('house.person.invite')}
            </button>
          )}
          <button type="button" className="button" onClick={actions.remove}>
            {t('house.person.remove')}
          </button>
        </div>
      )}
    </li>
  )
}

/**
 * How somebody answered the invitation you are part of: "ook uitgenodigd" while they haven't (to
 * the one who invited they are simply "uitgenodigd"), or that they said yes or no.
 */
function answerNote(member: HouseMember, state: HouseState): PlainKey | undefined {
  const invitation = state.invitation
  const answer = invitation?.people.find((person) => person.id === member.id)?.answer
  if (answer === undefined) return undefined
  if (answer === 'yes') return 'house.answer.yes'
  if (answer === 'no') return 'house.answer.no'
  return invitation?.from === state.you ? undefined : 'house.answer.open'
}
