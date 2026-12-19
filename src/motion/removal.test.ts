import { describe, expect, it } from 'vitest'
import { removalEnd, removalPlan } from './removal.ts'

describe('the picker of a removal', () => {
  it('gives each tool its own animation', () => {
    expect(removalPlan('bomb', 'full').variant).toBe('bomb')
    expect(removalPlan('erase', 'full').variant).toBe('erase')
  })

  it('only fades with less motion, and with the animations off', () => {
    for (const motion of ['gentle', 'off'] as const) {
      expect(removalPlan('bomb', motion).variant).toBe('fade')
      expect(removalPlan('erase', motion).variant).toBe('fade')
    }
  })

  it('takes about three quarters of a second for the bomb and a little less for the eraser', () => {
    expect(removalEnd(removalPlan('bomb', 'full'))).toBe(750)
    expect(removalEnd(removalPlan('erase', 'full'))).toBe(700)
  })
})
