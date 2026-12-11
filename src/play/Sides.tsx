import type { ReactNode } from 'react'
import { useText } from '../i18n/store.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import type { ShapeId } from '../shapes/shapes.ts'
import './Sides.css'

/** One of the two who play a side: its name, how it plays, and what stands next to the name. */
export interface Member {
  readonly name: string
  /** "Frankrijk · Moeilijk · Wildebras": how a country plays; a person has none. */
  readonly label?: string | undefined
  /** Next to the name: the hearts of a leader. */
  readonly extra?: ReactNode
}

/** A side of a game: its shape, its leader and, when it has one, its helper (a schildknaap). */
export interface SideOf {
  readonly shape: ShapeId
  readonly leader: Member
  readonly helper?: Member | undefined
}

interface SidesProps {
  sides: readonly SideOf[]
  /** The shape of the side that is to move, if the game goes on. */
  turn: string | null
}

/**
 * The sides of a game with helpers, next to each other: a group for each, named for a screen reader
 * ("Jij + Duitsland"), with the leader's colour on its edge. The side to move has its chip tinted
 * and a thick line under it, so it isn't told by colour alone, and `aria-current`. A helper has no
 * lives and is drawn with its dotted mark. See docs/architecture/board.md, A helper's marks.
 */
export function Sides({ sides, turn }: SidesProps) {
  const t = useText()
  return (
    <div className="sides">
      {sides.map(({ shape, leader, helper }) => (
        <div
          key={shape}
          className="side"
          role="group"
          aria-label={
            helper
              ? t('world.battle.side', { leader: leader.name, helper: helper.name })
              : leader.name
          }
          aria-current={shape === turn ? 'true' : undefined}
          data-turn={shape === turn || undefined}
          style={{ '--side': `var(--shape-${shape})` } as React.CSSProperties}
        >
          <MemberChip shape={shape} member={leader} />
          {helper && <MemberChip shape={shape} member={helper} helper />}
        </div>
      ))}
    </div>
  )
}

function MemberChip({
  shape,
  member,
  helper = false,
}: {
  shape: ShapeId
  member: Member
  helper?: boolean
}) {
  const t = useText()
  return (
    <div className="side-member" data-helper={helper || undefined}>
      <ShapeIcon shape={shape} size={26} decorative helper={helper} />
      <span className="side-text">
        <span className="side-name">
          {member.name}
          {member.extra}
        </span>
        {(helper || member.label !== undefined) && (
          <span className="side-label">
            {helper && <span>{t('world.battle.squire')}</span>}
            {member.label !== undefined && <span>{member.label}</span>}
          </span>
        )}
      </span>
    </div>
  )
}
