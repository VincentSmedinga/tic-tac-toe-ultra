import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { ToolsChoice } from './ToolsChoice.tsx'
import { ToolsSaid } from './ToolsSaid.tsx'

const big = { width: 7, height: 7, winLength: 5 }
const small = { width: 5, height: 7, winLength: 4 }

describe.each([
  {
    language: 'nl',
    name: 'Bom en gum',
    off: 'Uit',
    on: 'Aan',
    explain: 'Iedereen heeft één gum en één bom. Gebruik je er een, dan is dat je beurt.',
    tooSmall: 'Op een veld met meer dan 36 vakjes.',
    said: 'Met bom en gum',
  },
  {
    language: 'en',
    name: 'Bomb and eraser',
    off: 'Off',
    on: 'On',
    explain: 'Everybody has one eraser and one bomb. Using one is your turn.',
    tooSmall: 'On a field of more than 36 cells.',
    said: 'With bomb and eraser',
  },
  {
    language: 'fy',
    name: 'Bom en gom',
    off: 'Ut',
    on: 'Oan',
    explain: 'Elkenien hat ien gom en ien bom. Brûkst ien, dan is dat dyn beurt.',
    tooSmall: 'Op in fjild mei mear as 36 fakjes.',
    said: 'Mei bom en gom',
  },
] as const)('bom en gum for a new game in $language', (text) => {
  const card = () => within(screen.getByRole('group', { name: text.name }))
  const button = (name: string) => card().getByRole('button', { name })

  it('is off unless chosen, and says what it is', async () => {
    setLanguage(text.language)
    const onChange = vi.fn()
    render(<ToolsChoice value={false} field={big} onChange={onChange} />)
    expect(button(text.off)).toHaveAttribute('aria-pressed', 'true')
    expect(button(text.on)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(text.explain)).toBeVisible()
    await userEvent.setup().click(button(text.on))
    expect(onChange).toHaveBeenCalledWith(true)
    if (text.language !== 'nl') expect(dutchLeaks(text.language)).toEqual([])
  })

  it('can not be chosen on a field of 36 cells or fewer, and shows off', () => {
    setLanguage(text.language)
    render(<ToolsChoice value field={small} onChange={() => undefined} />)
    expect(button(text.on)).toBeDisabled()
    expect(button(text.off)).toBeDisabled()
    expect(button(text.off)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(text.tooSmall)).toBeVisible()
    if (text.language !== 'nl') expect(dutchLeaks(text.language)).toEqual([])
  })

  it('is said to who is about to play', () => {
    setLanguage(text.language)
    render(<ToolsSaid />)
    expect(screen.getByText(text.said)).toBeVisible()
  })
})
