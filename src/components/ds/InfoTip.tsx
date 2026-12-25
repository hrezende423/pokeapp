import { IconInfoCircle } from '@tabler/icons-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * The explanation behind an ⓘ (owner, 2026-12-19): a screen shows values, names,
 * settings and controls; how a figure is worked out, a legend or a rule sits in
 * here, one tap away, never in plain sight.
 *
 * Opens on hover, on keyboard focus and on a tap (which pins it until a tap
 * elsewhere, Escape, or a scroll). The panel is `position: fixed` at the trigger's
 * measured place, so a ScrollArea's overflow never clips it; it flips above the
 * trigger and slides left when the viewport has no room.
 *
 * The panel is PORTALLED to <body> and stays there while closed (`hidden`): the
 * trigger can sit in a heading or a label and still hold paragraphs (no invalid
 * nesting), it can point at the panel with aria-describedby, and a suite can still
 * read what it says.
 */
export function InfoTip({
  children,
  label = 'About this',
  testId,
}: {
  children: ReactNode
  /** The trigger's accessible name. */
  label?: string
  testId?: string
}) {
  const id = useId()
  const wrap = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = hover || focus || pinned
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  const close = useCallback(() => {
    setPinned(false)
    setHover(false)
    setFocus(false)
  }, [])

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
    const t = trigger.current.getBoundingClientRect()
    const p = panel.current.getBoundingClientRect()
    const gap = 6
    const edge = 8
    const left = Math.max(edge, Math.min(t.left, window.innerWidth - p.width - edge))
    const below = t.bottom + gap
    const top = below + p.height > window.innerHeight - edge ? Math.max(edge, t.top - gap - p.height) : below
    setPos({ left, top })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!wrap.current?.contains(t) && !panel.current?.contains(t)) close()
    }
    const onScroll = () => close()
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, close])

  return (
    <span
      ref={wrap}
      className="ds-infotip"
      data-ds="infotip"
      data-testid={testId}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
    >
      <button
        ref={trigger}
        type="button"
        className="ds-infotip-trigger"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={id}
        data-testid={testId ? `${testId}-trigger` : undefined}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setFocus(true)}
        onBlur={() => setFocus(false)}
        onClick={() => setPinned((v) => !v)}
      >
        <IconInfoCircle size={16} stroke={1.5} aria-hidden focusable="false" />
      </button>
      {createPortal(
        <div
          ref={panel}
          id={id}
          role="tooltip"
          className="ds-infotip-panel"
          hidden={!open}
          data-testid={testId ? `${testId}-panel` : undefined}
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
        >
          {children}
        </div>,
        document.body,
      )}
    </span>
  )
}
