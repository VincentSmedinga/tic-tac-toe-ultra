import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/**
 * The buttons of the question after a win go when it has been answered: the focus moves to the
 * button of the result that stays. Gives the ref of that button and what to call once answered.
 */
export function useFocusWhenAnswered(): readonly [RefObject<HTMLButtonElement | null>, () => void] {
  const button = useRef<HTMLButtonElement>(null)
  const [answered, setAnswered] = useState(false)
  useEffect(() => {
    if (answered) button.current?.focus({ preventScroll: true })
  }, [answered])
  const onAnswered = useCallback(() => {
    setAnswered(true)
  }, [])
  return [button, onAnswered]
}
