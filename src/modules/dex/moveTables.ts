/**
 * The tables inside move effect text. PokéAPI stores a move's effect as one line
 * with its markdown tables flattened ("Terrain | Effect ----- | ----- Building |
 * Paralyzes target Cave | ..."): the row breaks are gone, and a cell with spaces
 * in it cannot be told from the start of the next row, so the rows are written
 * out here. `EffectText` finds each table in the live text by its header and last
 * row, so the prose around it is always the bundle's, and falls back to the plain
 * line if a data refresh ever stops matching.
 */
export interface MoveTable {
  head: string[]
  rows: string[][]
}

const POWER_BY_WEIGHT: MoveTable = {
  head: ['Target’s weight', 'Power'],
  rows: [
    ['Up to 10kg', '20'],
    ['Up to 25kg', '40'],
    ['Up to 50kg', '60'],
    ['Up to 100kg', '80'],
    ['Up to 200kg', '100'],
    ['Above 200kg', '120'],
  ],
}

const POWER_BY_HP: MoveTable = {
  head: ['64 * current HP / max HP', 'Power'],
  rows: [
    ['0–1', '200'],
    ['2–5', '150'],
    ['6–12', '100'],
    ['13–21', '80'],
    ['22–42', '40'],
    ['43–64', '20'],
  ],
}

const POWER_BY_USER_WEIGHT: MoveTable = {
  head: ['User’s weight', 'Power'],
  rows: [
    ['Up to 2× the target’s weight', '40'],
    ['Up to 3× the target’s weight', '60'],
    ['Up to 4× the target’s weight', '80'],
    ['Up to 5× the target’s weight', '100'],
    ['More than 5× the target’s weight', '120'],
  ],
}

const terrains = (head: [string, string], rows: [string, string][]): MoveTable => ({ head, rows })

export const MOVE_TABLES: Record<string, MoveTable[]> = {
  'low-kick': [POWER_BY_WEIGHT],
  'grass-knot': [POWER_BY_WEIGHT],
  flail: [POWER_BY_HP],
  reversal: [POWER_BY_HP],
  'heavy-slam': [POWER_BY_USER_WEIGHT],
  'heat-crash': [POWER_BY_USER_WEIGHT],
  'electro-ball': [
    {
      head: ['User’s Speed', 'Power'],
      rows: [
        ['Up to 2× the target’s Speed', '60'],
        ['Up to 3× the target’s Speed', '80'],
        ['Up to 4× the target’s Speed', '120'],
        ['More than 4× the target’s Speed', '150'],
      ],
    },
  ],
  'trump-card': [
    {
      head: ['PP remaining', 'Power'],
      rows: [
        ['4 or more', '40'],
        ['3', '50'],
        ['2', '60'],
        ['1', '80'],
        ['0', '200'],
      ],
    },
  ],
  present: [
    {
      head: ['Effect', 'Chance'],
      rows: [
        ['Inflicts regular damage with 40 power', '40%'],
        ['Inflicts regular damage with 80 power', '30%'],
        ['Inflicts regular damage with 120 power', '10%'],
        ['Heals the target for 1/4 its max HP', '20%'],
      ],
    },
  ],
  magnitude: [
    {
      head: ['Magnitude', 'Power', 'Chance'],
      rows: [
        ['4', '10', '5%'],
        ['5', '30', '10%'],
        ['6', '50', '20%'],
        ['7', '70', '30%'],
        ['8', '90', '20%'],
        ['9', '110', '10%'],
        ['10', '150', '5%'],
      ],
    },
  ],
  'hidden-power': [
    {
      head: ['Value', 'Type'],
      rows: [
        ['0', 'Fighting'],
        ['1', 'Flying'],
        ['2', 'Poison'],
        ['3', 'Ground'],
        ['4', 'Rock'],
        ['5', 'Bug'],
        ['6', 'Ghost'],
        ['7', 'Steel'],
        ['8', 'Fire'],
        ['9', 'Water'],
        ['10', 'Grass'],
        ['11', 'Electric'],
        ['12', 'Psychic'],
        ['13', 'Ice'],
        ['14', 'Dragon'],
        ['15', 'Dark'],
      ],
    },
  ],
  'nature-power': [
    terrains(
      ['Terrain', 'Selected move'],
      [
        ['Building', 'Tri Attack'],
        ['Cave', 'Rock Slide'],
        ['Deep water', 'Hydro Pump'],
        ['Desert', 'Earthquake'],
        ['Grass', 'Seed Bomb'],
        ['Mountain', 'Rock Slide'],
        ['Road', 'Earthquake'],
        ['Shallow water', 'Hydro Pump'],
        ['Snow', 'Blizzard'],
        ['Tall grass', 'Seed Bomb'],
        ['Electric Terrain', 'Thunderbolt'],
        ['Grassy Terrain', 'Energy Ball'],
        ['Misty Terrain', 'Moonblast'],
      ],
    ),
    terrains(
      ['Terrain', 'Selected move'],
      [
        ['Courtyard', 'Tri Attack'],
        ['Crystal', 'Rock Slide'],
        ['Gateway', 'Hydro Pump'],
        ['Magma', 'Rock Slide'],
        ['Main Street', 'Tri Attack'],
        ['Neon', 'Tri Attack'],
        ['Stargazer', 'Rock Slide'],
        ['Sunny Park', 'Seed Bomb'],
        ['Sunset', 'Earthquake'],
        ['Waterfall', 'Seed Bomb'],
      ],
    ),
  ],
  'secret-power': [
    terrains(
      ['Terrain', 'Effect'],
      [
        ['Building', 'Paralyzes target'],
        ['Cave', 'Makes target flinch'],
        ['Deep water', 'Lowers target’s Attack by one stage'],
        ['Desert', 'Lowers target’s accuracy by one stage'],
        ['Grass', 'Puts target to sleep'],
        ['Mountain', 'Makes target flinch'],
        ['Road', 'Lowers target’s accuracy by one stage'],
        ['Shallow water', 'Lowers target’s Attack by one stage'],
        ['Snow', 'Freezes target'],
        ['Tall grass', 'Puts target to sleep'],
      ],
    ),
    terrains(
      ['Terrain', 'Effect'],
      [
        ['Courtyard', 'Paralyzes target'],
        ['Crystal', 'Makes target flinch'],
        ['Gateway', 'Lowers target’s Attack by one stage'],
        ['Magma', 'Makes target flinch'],
        ['Main Street', 'Paralyzes target'],
        ['Neon', 'Paralyzes target'],
        ['Stargazer', 'Makes target flinch'],
        ['Sunny Park', 'Puts target to sleep'],
        ['Sunset', 'Lowers target’s accuracy by one stage'],
        ['Waterfall', 'Puts target to sleep'],
      ],
    ),
  ],
  camouflage: [
    terrains(
      ['Terrain', 'New type'],
      [
        ['Building', 'Normal'],
        ['Cave', 'Rock'],
        ['Desert', 'Ground'],
        ['Grass', 'Grass'],
        ['Mountain', 'Rock'],
        ['Ocean', 'Water'],
        ['Pond', 'Water'],
        ['Road', 'Ground'],
        ['Snow', 'Ice'],
        ['Tall grass', 'Grass'],
      ],
    ),
    terrains(
      ['Terrain', 'New type'],
      [
        ['Courtyard', 'Normal'],
        ['Crystal', 'Rock'],
        ['Gateway', 'Water'],
        ['Magma', 'Rock'],
        ['Main Street', 'Normal'],
        ['Neon', 'Normal'],
        ['Stargazer', 'Rock'],
        ['Sunny Park', 'Grass'],
        ['Sunset', 'Ground'],
        ['Waterfall', 'Grass'],
      ],
    ),
  ],
}
