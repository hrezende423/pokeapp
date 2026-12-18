# Battle Frontier

Module rules; the root `CLAUDE.md` still applies. Layout source: the redesign mockups
`public/mockups/frontier-redesign-*.html` (owner, approved as drawn 2026-12-15).

- **Facilities is an index, an article per facility, and the shared rules one click
  down** (`article.tsx`, `useFacilityView.ts`). The open view is module-local state, never
  a back-stack step; picking the nav entry again returns to the index (`moduleNonce`).
  Trainer Hill is not a Frontier facility: it lives under Trainer Hill & Tower only.
- **Every team is a Team Library card** through `team-builder/ui/FrontierMemberCardV2`,
  which draws the signed-off `MemberCard variant="compact"` unchanged inside the Library's
  own `.tb .tb-team-members` host (`FrontierCards.tsx`). Never restyle the card from here
  beyond `.bf-cards` (row wrap, the selected card's line). The selected card's item, moves
  and EVs go in the strip below it.
- **Brain teams carry no ability slot** in the bundle, so their cards show the nature alone.
  Do not fill one in.
- **Facility images are Bulbapedia's fair-use game screenshots**, not CC: each drawn image
  carries its credit line. They are hosted as the `frontier-art` release of
  `hrezende423/pokeapp-sprites` and runtime-cached by the artwork rule, never precached and
  never hotlinked (`reference/facilityImages.ts`). Add one by uploading to that release, then
  listing it there; the suite asserts every URL answers 200.
- **No animated image on these screens** (owner, 2026-11-23): the cards' artwork is static;
  `frontier-art` is the only pokeapp-sprites release a Frontier screen may request.
- **Sets & Trainers show every set, never a page of them** (owner, 2026-12-18), as cards or, under
  the Grid/List switch, `SetsTable`: Bulbapedia's set table, text only, final stats only (no base stats, no
  EVs), from an IV slider (seeded 31, or the trainer's own in a pool) and a Lv. 50 / Open
  toggle that recomputes, never filters (Open shown at Level 100). The list view turns on
  the shell ScrollArea's `horizontal` axis, so the sideways bar is in the frame. No ability column: it is random in Gen 3.
- **The tracker's "Show artwork" box** (`tracker/artwork.ts`, `tracker/SpeciesArt.tsx`) puts the
  same card above every species picker, from the species alone: no item, nature or ability.
  Nothing picked, Unknown or Not seen is the blank silhouette, built from the card's own lines
  so it is exactly as tall. Ticked, every species column is the card's 127px; unticked, the
  screen is as before. The setting is the device's (`pokeapp:tracker-artwork`), never in the
  tracker document (mockup `frontier-tracker-artwork.html`, approved 2026-12-17).
