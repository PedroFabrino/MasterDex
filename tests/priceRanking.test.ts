import { describe, it, expect, beforeAll } from 'vitest'
import { ensureDatabaseTables, rawClient } from '../server/db/index.js'
import { pricingRepository } from '../server/repositories/pricingRepository.js'
import { pickTcgplayerMarketUsd } from '../server/services/tcgplayerPriceService.js'
import { app } from '../server/app.js'
import { rankBinderCardsByPrice } from '../src/lib/priceRanking'
import type { CollectedSlot } from '../src/data/pokemon'

function slot(pokemonId: number, cardId: string | null): CollectedSlot {
  return {
    pokemonId,
    tcgCard: cardId
      ? { id: cardId, name: `Card ${cardId}`, setName: 'Test Set', number: '1/100', imageUrl: '' }
      : null,
  }
}

describe('rankBinderCardsByPrice', () => {
  const collected: Record<number, CollectedSlot> = {
    1: slot(1, 'c-bulba'),
    4: slot(4, 'c-char'),
    7: slot(7, 'c-squirt'),
    25: slot(25, null), // collected sprite only, no card selected
    150: slot(150, 'c-mewtwo'),
  }
  const prices = { 'c-bulba': 3.5, 'c-char': 120, 'c-squirt': null, 'c-mewtwo': 40 }

  it('lists only slots with a selected card, most expensive first, unpriced last', () => {
    const ranked = rankBinderCardsByPrice(collected, prices, 'desc')
    expect(ranked.map((e) => e.pokemon.id)).toEqual([4, 150, 1, 7])
    expect(ranked[0].priceUsd).toBe(120)
    expect(ranked[3].priceUsd).toBeNull()
  })

  it('sorts cheapest first and still keeps unpriced cards last', () => {
    const ranked = rankBinderCardsByPrice(collected, prices, 'asc')
    expect(ranked.map((e) => e.pokemon.id)).toEqual([1, 150, 4, 7])
  })
})

describe('TCGplayer price endpoint', () => {
  beforeAll(async () => {
    await ensureDatabaseTables(rawClient)
    await pricingRepository.upsertPrice({
      cardId: 'test-rank-card-001',
      provider: 'ligapokemon',
      nativePrice: 500,
      currency: 'BRL',
    })
    await pricingRepository.upsertPrice({
      cardId: 'test-rank-card-001',
      provider: 'tcgdex_tcgplayer',
      nativePrice: 42.5,
      currency: 'USD',
    })
  })

  it('ignores non-TCGplayer quotes', () => {
    const now = new Date()
    const quotes = [
      { id: 'a', cardId: 'x', provider: 'ligapokemon', condition: 'NM', nativePrice: 99, currency: 'BRL', recordedAt: now },
    ] as any
    expect(pickTcgplayerMarketUsd(quotes)).toBeNull()
  })

  it('returns the TCGplayer USD market price for each card', async () => {
    const res = await app.request('/api/tcg/cards/tcgplayer-prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardIds: ['test-rank-card-001'] }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.prices['test-rank-card-001']).toBe(42.5)
  })

  it('rejects an invalid payload', async () => {
    const res = await app.request('/api/tcg/cards/tcgplayer-prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardIds: 'nope' }),
    })
    expect(res.status).toBe(400)
  })
})
