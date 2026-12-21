import { useState } from 'react'
import { BrainHead, BrainLayout } from './Brains'
import { Gen4BrainTeams } from './OtherFacilities'
import { Num } from './parts'
import { GEN4_FACILITIES, HGSS_FLAG, HGSS_FLAG_SHORT, type Gen4Game } from './reference/gen4'
import { InfoTip } from '../../components/ds/InfoTip'

/**
 * Brains for Platinum and HeartGold/SoulSilver: the five Frontier Brains in
 * Emerald's layout (Brains.tsx), when each is met (reference/gen4.ts), and
 * their teams as Team Library cards.
 *
 * THE TEAMS ARE THE DISASSEMBLY'S. pokeplatinum's frontier trainer data gives each
 * Brain two trainers, Silver Print then Gold Print (the Trainer Dex's T306-T315,
 * by class), each drawing from its own sets: Palmer and Dahlia three, Darach six
 * (two per Pokémon; reference/gen4Brains.ts). Thorton and Argenta have none:
 * Thorton draws rentals, Argenta a Pokémon matched to yours. The Trainer Dex's
 * Bulbapedia teams (brain-palmer-1 etc.) hold exactly these sets;
 * verify:frontier-reference asserts it.
 *
 * HeartGold/SoulSilver read the same partition data (Platinum's pool, flagged).
 */
export function Gen4Brains({ game }: { game: Gen4Game }) {
  const [picked, setPicked] = useState<string>(GEN4_FACILITIES[0].id)
  const f = GEN4_FACILITIES.find((x) => x.id === picked) ?? GEN4_FACILITIES[0]
  return (
    <div className="bf-stack" data-layout="brain-list" data-game={game}>
      {game === 'heartgold-soulsilver' && (
        <p className="bf-flag" data-layout="frontier-flag" data-testid="frontier-hgss-flag">
          {HGSS_FLAG_SHORT}
          <InfoTip label="About HeartGold/SoulSilver">
            <p>{HGSS_FLAG} The teams below are Platinum’s.</p>
          </InfoTip>
        </p>
      )}
      <BrainLayout
        rail={GEN4_FACILITIES.map((x) => ({ id: x.id, name: x.brain.name, place: x.name.replace(/^Battle /, '') }))}
        picked={f.id}
        pick={setPicked}
      >
        <section className="bf-brain" data-layout="brain" data-facility={f.id} aria-label={f.brain.name}>
          <BrainHead
            name={f.brain.name}
            meta={`${f.brain.title} · ${f.name}`}
            facts={[
              [
                'Silver Print',
                <>
                  battle <Num n={f.silver} />
                </>,
              ],
              [
                'Gold Print',
                <>
                  battle <Num n={f.gold} />
                </>,
              ],
              ...(f.brainWhen ? [['When', f.brainWhen] as [string, string]] : []),
            ]}
          />
          <Gen4BrainTeams key={f.id} f={f} game={game} />
        </section>
      </BrainLayout>
    </div>
  )
}
