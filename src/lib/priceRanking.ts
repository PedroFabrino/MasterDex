import { POKEMON, type CollectedSlot, type Pokemon } from "@/data/pokemon"

export type PriceSortDirection = "desc" | "asc"

export interface PricedBinderEntry {
  pokemon: Pokemon
  slot: CollectedSlot
  priceUsd: number | null
}

/**
 * Lists every binder slot that has a TCG card assigned, ordered by TCGplayer price.
 * Cards without a known price always go last, in Pokédex order.
 */
export function rankBinderCardsByPrice(
  collected: Record<number, CollectedSlot>,
  prices: Record<string, number | null | undefined>,
  direction: PriceSortDirection = "desc"
): PricedBinderEntry[] {
  const entries: PricedBinderEntry[] = []
  for (const pokemon of POKEMON) {
    const slot = collected[pokemon.id]
    if (!slot?.tcgCard) continue
    const price = prices[slot.tcgCard.id]
    entries.push({ pokemon, slot, priceUsd: typeof price === "number" ? price : null })
  }

  return entries.sort((a, b) => {
    if (a.priceUsd === null && b.priceUsd === null) return a.pokemon.id - b.pokemon.id
    if (a.priceUsd === null) return 1
    if (b.priceUsd === null) return -1
    const diff = direction === "desc" ? b.priceUsd - a.priceUsd : a.priceUsd - b.priceUsd
    return diff !== 0 ? diff : a.pokemon.id - b.pokemon.id
  })
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value)
}
