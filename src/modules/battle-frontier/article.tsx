import type { ReactNode } from 'react'
import { FacilityArt } from './FrontierCards'
import type { FacilityView } from './useFacilityView'

/**
 * The Bulbapedia-style layout the Facilities screen shares across games
 * (mockups frontier-redesign-facilities / -facility): an index of facilities,
 * one facility as an article (lead and sections beside an infobox), and the
 * rules the Frontier shares, one click down. Which of the three is open is
 * module-local state, never a back-stack step, like Sets & Trainers' views.
 */

/** One facility on the index: its image, its name (opens it), one sentence, a fact or two. */
export function IndexEntry({
  game,
  id,
  name,
  lead,
  facts,
  open,
}: {
  game: string
  id: string
  name: string
  lead: string
  facts: [string, string][]
  open: () => void
}) {
  return (
    <article className="bf-entry" data-layout="facility-entry" data-facility={id}>
      <div className="bf-entry-art" style={{ gridArea: 'art' }}>
        <FacilityArt game={game} facility={id} size="index" />
      </div>
      <div className="bf-entry-body" style={{ gridArea: 'body' }}>
        <h2 className="bf-name">
          <button type="button" className="bf-link" data-testid={`facility-open-${id}`} onClick={open}>
            {name}
          </button>
        </h2>
        <p>{lead}</p>
        {facts.map(([k, v]) => (
          <p key={k} className="bf-entry-fact">
            <span className="bf-caps">{k}</span> <span className="bf-muted">{v}</span>
          </p>
        ))}
      </div>
    </article>
  )
}

/** The index: an intro, the entries, the shared links, and one credit line for the images. */
export function FacilityIndex({ intro, entries, shared }: { intro: string; entries: ReactNode; shared: ReactNode }) {
  return (
    <div className="bf-index" data-layout="facility-index-page">
      <p className="bf-lead" data-layout="facilities-lead">
        {intro}
      </p>
      <div className="bf-entries" data-layout="facility-index">
        {entries}
      </div>
      <p className="bf-credit" data-layout="facility-credit">
        Images: Bulbapedia · game screenshots, fair use
      </p>
      {shared}
    </div>
  )
}

/** "Across the Frontier": each link opens the shared view at its section. */
export function SharedLinks({
  links,
  go,
}: {
  links: { focus: string; label: string; hint: string }[]
  go: (v: FacilityView) => void
}) {
  return (
    <section className="bf-shared-links" data-layout="frontier-shared-links" aria-label="Across the Frontier">
      <h2 className="bf-name bf-section-title">Across the Frontier</h2>
      <div className="bf-link-grid" data-layout="shared-links">
        {links.map((l) => (
          <div key={l.focus}>
            <button
              type="button"
              className="bf-link bf-strong"
              data-testid={`shared-open-${l.focus}`}
              onClick={() => go({ kind: 'shared', focus: l.focus })}
            >
              {l.label}
            </button>
            <p className="bf-muted">{l.hint}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Back to the index, and the other facilities as a row of names (the open one is plain text). */
export function ArticleNav({
  current,
  facilities,
  go,
}: {
  current?: string
  facilities: readonly { id: string; name: string }[]
  go: (v: FacilityView) => void
}) {
  return (
    <nav className="bf-article-nav" data-layout="facility-nav" aria-label="Facilities">
      <button type="button" className="bf-link bf-strong" data-testid="facility-back" onClick={() => go({ kind: 'index' })}>
        ← Facilities
      </button>
      <p className="bf-switch" data-layout="facility-switch">
        {facilities.map((f) =>
          f.id === current ? (
            <span key={f.id} className="bf-strong" aria-current="page">
              {f.name}
            </span>
          ) : (
            <button
              key={f.id}
              type="button"
              className="bf-link bf-muted"
              data-testid={`facility-switch-${f.id}`}
              onClick={() => go({ kind: 'facility', id: f.id })}
            >
              {f.name}
            </button>
          ),
        )}
      </p>
    </nav>
  )
}

/** One facility: lead and sections in `main`, the infobox beside it, the Brain (or Trainer Hill's floors) below both. */
export function Article({
  id,
  nav,
  title,
  main,
  infobox,
  brain,
  layout = 'facility-detail',
}: {
  id: string
  nav?: ReactNode
  title: string
  main: ReactNode
  infobox: ReactNode
  brain?: ReactNode
  /** The region's name (`?layout=1`). */
  layout?: string
}) {
  return (
    <section className={nav ? 'bf-article' : 'bf-article bf-article-bare'} data-layout={layout} data-facility={id} aria-label={title}>
      {nav && <div style={{ gridArea: 'nav' }}>{nav}</div>}
      <div className="bf-article-main" style={{ gridArea: 'main' }} data-layout="facility-main">
        <h2 className="bf-name bf-article-title">{title}</h2>
        {main}
      </div>
      <aside className="bf-infobox" style={{ gridArea: 'info' }} data-layout="facility-infobox">
        {infobox}
      </aside>
      {brain && (
        <section className="bf-article-brain" style={{ gridArea: 'brain' }} data-layout="facility-brain">
          {brain}
        </section>
      )}
    </section>
  )
}
