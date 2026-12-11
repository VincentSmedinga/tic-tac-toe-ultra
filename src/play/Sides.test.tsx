import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { Sides } from './Sides.tsx'
import type { SideOf } from './Sides.tsx'
import sidesCss from './Sides.css?raw'

const SIDES: readonly SideOf[] = [
  {
    shape: 'cross',
    leader: { name: 'Jij', extra: <span>♥♥♥</span> },
    helper: { name: 'Duitsland', label: 'Duitsland · Gemiddeld · Wild' },
  },
  { shape: 'circle', leader: { name: 'Frankrijk', label: 'Frankrijk · Moeilijk · Wild' } },
]

afterEach(() => {
  setLanguage('nl')
})

describe('Sides', () => {
  it('is a group per side, named after its leader and its helper', () => {
    render(<Sides sides={SIDES} turn="cross" />)
    expect(screen.getByRole('group', { name: 'Jij + Duitsland' })).toBeVisible()
    // A side without a helper is named after its leader alone.
    expect(screen.getByRole('group', { name: 'Frankrijk' })).toBeVisible()
  })

  it('marks the side to move with aria-current and a line, not by colour alone', () => {
    const { rerender } = render(<Sides sides={SIDES} turn="circle" />)
    expect(screen.getByRole('group', { name: 'Frankrijk' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('group', { name: 'Jij + Duitsland' })).not.toHaveAttribute(
      'aria-current',
    )
    rerender(<Sides sides={SIDES} turn={null} />)
    expect(document.querySelector('[aria-current]')).toBeNull()
    // The line under the side to move is a thick inset shadow: it takes room the other side keeps too.
    expect(sidesCss).toMatch(
      /\.side\[data-turn\][^{]*\{[^}]*box-shadow: inset 0 -0\.375rem 0 0 var\(--side\)/,
    )
  })

  it('has the leader’s colour on the edge of the side, and the helper dotted in the same shape', () => {
    render(<Sides sides={SIDES} turn="cross" />)
    const mine = screen.getByRole('group', { name: 'Jij + Duitsland' })
    expect(mine.style.getPropertyValue('--side')).toBe('var(--shape-cross)')
    const [leader, helper] = within(mine).getAllByText(/./).length
      ? mine.querySelectorAll('svg')
      : []
    expect(leader).not.toHaveAttribute('data-helper')
    expect(helper).toHaveAttribute('data-helper')
  })

  it('says that the helper is a squire, in the language of the page', () => {
    setLanguage('en')
    render(<Sides sides={SIDES} turn="cross" />)
    expect(screen.getByText('squire')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Jij + Duitsland' })).toBeVisible()
    expect(dutchLeaks('en').filter((text) => text === 'schildknaap')).toEqual([])
  })

  it('says it in Frisian too', () => {
    setLanguage('fy')
    render(<Sides sides={SIDES} turn="cross" />)
    expect(screen.getByText('skyldknaap')).toBeVisible()
    expect(dutchLeaks('fy').filter((text) => text === 'schildknaap')).toEqual([])
  })
})
