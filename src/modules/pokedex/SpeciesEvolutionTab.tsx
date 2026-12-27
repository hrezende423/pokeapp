import { useMemo } from 'react'
import { chainForGeneration, getEvolutionChain } from '../../data'
import type { Species } from '../../data'
import { EvolutionTree } from './EvolutionTree'

/** The Evolution tab: the chart that used to share the Info tab with the base stats. */
export function SpeciesEvolutionTab({
  species,
  generation,
  onSelectSpecies,
}: {
  species: Species
  generation: number
  onSelectSpecies?: (id: number) => void
}) {
  // As the chain stood in this generation: no Sneasler under a Gen 4 selection.
  const chain = useMemo(() => {
    const raw =
      species.evolution_chain_id != null ? getEvolutionChain(species.evolution_chain_id) : undefined
    return raw ? chainForGeneration(raw, generation, species.id) : undefined
  }, [species.evolution_chain_id, species.id, generation])

  return (
    <div className="species-evolution" data-testid="species-evolution">
      {chain ? (
        <EvolutionTree chain={chain.chain} currentId={species.id} onSelect={onSelectSpecies} />
      ) : (
        <p className="species-info-caption">No evolution chain data.</p>
      )}
    </div>
  )
}
