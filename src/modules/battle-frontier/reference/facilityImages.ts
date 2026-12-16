/**
 * One image per facility, for the Facilities index, a facility's infobox and
 * Trainer Hill & Tower. PURE: no React, no loader.
 *
 * SOURCE: Bulbapedia (Bulbagarden Archives). Every file is a Nintendo / Game
 * Freak game screenshot or game artwork that Bulbapedia uses under fair use
 * (Template:I-Fairuse-screenshot-game): NOT CC-licensed, so each one carries its
 * credit line wherever it is drawn. PokéAPI has none of these.
 *
 * HOSTED like the sprites (src/data/CLAUDE.md): GitHub Release assets in
 * hrezende423/pokeapp-sprites, tag `frontier-art`, runtime-cached by the
 * service worker's artwork rule (vite.config.ts), NEVER precached and never
 * hotlinked from Bulbapedia. The three Gen 4 interiors were resized to 640px
 * wide and saved as JPEG; the rest are the archive's files unchanged.
 * verify:frontier-reference asserts every URL here answers 200.
 */

const BASE = 'https://github.com/hrezende423/pokeapp-sprites/releases/download/frontier-art'

export interface FacilityImage {
  url: string
  width: number
  height: number
  /** The Bulbagarden Archives file it came from, for the credit line. */
  source: string
  alt: string
}

const img = (file: string, width: number, height: number, source: string, alt: string): FacilityImage => ({
  url: `${BASE}/${file}`,
  width,
  height,
  source,
  alt,
})

/** Keyed `${game}:${facility}`; a facility both Gen 4 games share is keyed `gen4:${facility}`. */
const IMAGES: Record<string, FacilityImage> = {
  'emerald:tower': img('emerald-tower.png', 317, 337, 'Battle_Tower_E.png', 'The Battle Tower, Emerald'),
  'emerald:dome': img('emerald-dome.png', 300, 299, 'Battle_Dome_E.png', 'The Battle Dome, Emerald'),
  'emerald:palace': img('emerald-palace.png', 337, 242, 'Battle_Palace_E.png', 'The Battle Palace, Emerald'),
  'emerald:arena': img('emerald-arena.png', 252, 322, 'Battle_Arena_E.png', 'The Battle Arena, Emerald'),
  'emerald:factory': img('emerald-factory.png', 299, 257, 'Battle_Factory_E.png', 'The Battle Factory, Emerald'),
  'emerald:pike': img('emerald-pike.png', 233, 330, 'Battle_Pike_E.png', 'The Battle Pike, Emerald'),
  'emerald:pyramid': img('emerald-pyramid.png', 309, 407, 'Battle_Pyramid_E.png', 'The Battle Pyramid, Emerald'),
  'emerald:trainer-hill': img('emerald-trainer-hill.png', 223, 259, 'Trainer_Hill_E.png', 'Trainer Hill, Emerald'),
  'firered-leafgreen:trainer-tower': img(
    'firered-leafgreen-trainer-tower.png',
    304,
    272,
    'Trainer_Tower_Entrance.png',
    'The Trainer Tower entrance, FireRed and LeafGreen',
  ),
  'platinum:tower': img('platinum-tower.png', 480, 396, 'Battle_Tower_Pt.png', 'The Battle Tower, Platinum'),
  'heartgold-soulsilver:tower': img(
    'heartgold-soulsilver-tower.png',
    480,
    396,
    'Battle_Tower_HGSS.png',
    'The Battle Tower, HeartGold and SoulSilver',
  ),
  'gen4:factory': img('gen4-factory.png', 256, 192, 'Battle_Factory_exterior_PtHGSS.png', 'The Battle Factory, Platinum'),
  'gen4:hall': img('gen4-hall.jpg', 640, 433, 'Battle_Hall.png', 'Inside the Battle Hall'),
  'gen4:castle': img('gen4-castle.jpg', 640, 433, 'Battle_Castle.png', 'Inside the Battle Castle'),
  'gen4:arcade': img('gen4-arcade.jpg', 640, 433, 'Battle_Roulette.png', 'The Battle Arcade’s game board'),
}

const GEN4 = new Set(['platinum', 'heartgold-soulsilver'])

/** The facility's image in this game, or null when there is none. */
export function facilityImage(game: string, facility: string): FacilityImage | null {
  return IMAGES[`${game}:${facility}`] ?? (GEN4.has(game) ? IMAGES[`gen4:${facility}`] : undefined) ?? null
}

/** Every image, for the suite's "every URL answers" check. */
export const ALL_FACILITY_IMAGES: readonly FacilityImage[] = Object.values(IMAGES)

/** The credit line drawn under every image. */
export const imageCredit = (image: FacilityImage): string =>
  `Image: Bulbapedia, ${image.source.replace(/_/g, ' ')} · game screenshot, fair use`
