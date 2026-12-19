import type { CardPriceRecord } from '../db/schema.js'
import { tcgdexPricingService } from './tcgdexPricingService.js'

const TCGPLAYER_PROVIDERS = new Set(['tcgdex_tcgplayer', 'tcgplayer', 'tcgcsv'])

/**
 * Picks the TCGplayer market price (USD, Near Mint) from a card's stored quotes.
 * Returns null when the card has no TCGplayer quote.
 */
export function pickTcgplayerMarketUsd(quotes: CardPriceRecord[]): number | null {
  const tcgQuotes = quotes.filter(
    (q) => TCGPLAYER_PROVIDERS.has(q.provider) && q.currency.toUpperCase() === 'USD' && q.nativePrice > 0
  )
  if (tcgQuotes.length === 0) return null
  const nm = tcgQuotes.find((q) => (q.condition || 'NM') === 'NM')
  return Math.round((nm ?? tcgQuotes[0]).nativePrice * 100) / 100
}

export class TcgplayerPriceService {
  /** Resolves TCGplayer market prices for the given cards, fetching stale or missing quotes first. */
  async getMarketPricesUsd(cardIds: string[]): Promise<Record<string, number | null>> {
    const uniqueIds = Array.from(new Set(cardIds.filter(Boolean)))
    const pricesMap = await tcgdexPricingService.ensureCardsPricing(uniqueIds)
    const result: Record<string, number | null> = {}
    for (const id of uniqueIds) {
      result[id] = pickTcgplayerMarketUsd(pricesMap.get(id) || [])
    }
    return result
  }
}

export const tcgplayerPriceService = new TcgplayerPriceService()
