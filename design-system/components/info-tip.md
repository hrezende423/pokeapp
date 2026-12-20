# Info tip (`InfoTip`)
Implemented by `src/components/ds/InfoTip.tsx` (styles `.ds-infotip*` in `src/components/ds/ds.css`). The explanation behind an ⓘ (owner, 2026-12-19): outside the Poképedia a screen shows values, names, settings, icons and controls; how a figure is worked out, a legend, a rule or a caveat sits in here, one tap away, never in plain sight.
**Anatomy:** a trigger — Tabler `IconInfoCircle`, 16px, 1.5px stroke, `--color-text-muted`, no box, `cursor: help`, 4px (`--space-1`) after the text it sits beside · a panel — `position: fixed` at the trigger's measured place, portalled to `<body>`, max 22rem wide, padding 8px 12px, caption type, `--color-text-default` on `--color-bg-surface`, 1px `--color-border-hairline`, `--radius-md`.
| State | Look |
|---|---|
| closed | the panel is `hidden` (still in the DOM, the trigger's `aria-describedby`) |
| open (hover, keyboard focus, or a tap that pins it) | panel shown 6px below the trigger; above it and slid left when the window has no room |
| trigger hover / open | `--color-text-default` |
| trigger focus-visible | 1px `--color-border-strong` outline, 2px offset |
**Behaviour:** hover opens and leaving closes; a tap pins it open until a tap elsewhere, Escape or a scroll. Inside a `<label>` the trigger does not toggle the control.
**Where it goes:** beside the heading or label it explains (`Section`'s and `ToolShell`'s `info`, `Article`'s `info`); alone on a line only where nothing names the thing it explains.
**Rules:** elevation is a tone-step and a hairline, never a shadow; no badge, no accent. Text that must be seen to use the screen (a value, a warning that changes the answer, an error) stays in plain sight.
**A11y:** a real `<button>` with an accessible name (`label`, e.g. "About the Matrix") and `aria-expanded`; the panel is `role="tooltip"`.
