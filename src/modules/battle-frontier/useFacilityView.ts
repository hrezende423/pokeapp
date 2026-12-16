import { useEffect, useRef, useState } from 'react'
import { useNav } from '../nav/navContext'

/** Which Facilities view is open (article.tsx): the index, one facility, or the shared rules. */
export type FacilityView = { kind: 'index' } | { kind: 'facility'; id: string } | { kind: 'shared'; focus?: string }

/**
 * The open view, back at the index whenever the nav entry is picked again
 * (`moduleNonce`, nav/navContext.ts), and scrolled to its top (or to the shared
 * section it was opened for) on every change.
 */
export function useFacilityView(): [FacilityView, (v: FacilityView) => void, React.RefObject<HTMLDivElement | null>] {
  const { moduleNonce } = useNav()
  const [state, setState] = useState<{ nonce: number; view: FacilityView }>({ nonce: moduleNonce, view: { kind: 'index' } })
  const view: FacilityView = state.nonce === moduleNonce ? state.view : { kind: 'index' }
  const ref = useRef<HTMLDivElement | null>(null)
  const first = useRef(true)
  const key = view.kind === 'facility' ? `f:${view.id}` : view.kind === 'shared' ? `s:${view.focus ?? ''}` : 'i'
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const target =
      (view.kind === 'shared' && view.focus && ref.current?.querySelector(`[data-layout="${view.focus}"]`)) || ref.current
    target?.scrollIntoView({ block: 'start' })
    // `key` names the view; `view` itself is a new object every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [view, (v) => setState({ nonce: moduleNonce, view: v }), ref]
}
