import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { ptcgFallbackImage, withFallbackImage } from '../server/services/cardImageFallback.js'
import { numberKey, nameKey } from '../server/scripts/syncPtcgImageFallback.js'
import { expansionsRepository } from '../server/repositories/expansionsRepository.js'

describe('card image fallback for cards TCGdex has no scan for', () => {
  it('maps a TCGdex card id to PokemonTCG scans', () => {
    expect(ptcgFallbackImage('swsh4.5sv-SV001')).toEqual({
      imageUrl: 'https://images.pokemontcg.io/swsh45sv/SV001_hires.png',
      thumbnailUrl: 'https://images.pokemontcg.io/swsh45sv/SV001.png',
    })
    expect(ptcgFallbackImage('swsh12.5gg-GG01')?.imageUrl).toContain('/swsh12pt5gg/GG01')
    expect(ptcgFallbackImage('not-a-card-1')).toBeNull()
  })

  it('keeps an existing image and fills a missing one', () => {
    const withImage = { id: 'swsh4.5sv-SV001', imageUrl: 'https://example.test/a.png' }
    expect(withFallbackImage(withImage)).toBe(withImage)
    expect(withFallbackImage({ id: 'smp-SM125', imageUrl: null }).imageUrl).toContain('/smp/SM125_hires.png')
  })

  it('normalizes collector numbers and names across catalogs', () => {
    expect(numberKey('SV001')).toBe('SV1')
    expect(numberKey('085')).toBe('85')
    expect(numberKey('77a')).toBe('77A')
    expect(nameKey('Basic Grass Energy')).toBe(nameKey('Grass Energy'))
    expect(nameKey('Rocket’s Scizor')).toBe(nameKey("Rocket's Scizor"))
  })

  it('catalog cards from sets TCGdex never scanned now come with an image', async () => {
    const shiny = await expansionsRepository.getAllCardsByExpansionId('swsh4.5sv')
    expect(shiny.length).toBeGreaterThan(100)
    expect(shiny.every((c) => Boolean(c.imageUrl))).toBe(true)
  })

  it('covers more than half of the catalog cards that TCGdex has no scan for', () => {
    const baseline = JSON.parse(fs.readFileSync('server/data/tcgdexSetCards.json', 'utf-8')) as Array<{ id: string; imageUrl: string | null }>
    const missing = baseline.filter((c) => !c.imageUrl)
    const covered = missing.filter((c) => ptcgFallbackImage(c.id))
    expect(covered.length / missing.length).toBeGreaterThan(0.5)
  })
})

describe('repairStoredCardImage', () => {
  it('replaces a guessed TCGdex URL missing its series segment', async () => {
    const { repairStoredCardImage } = await import('../server/services/cardImageFallback.js')
    expect(repairStoredCardImage('smp-SM125', 'https://assets.tcgdex.net/en/smp/SM125/high.webp')).toContain('images.pokemontcg.io/smp/SM125')
    expect(repairStoredCardImage('smp-SM125', null)).toContain('images.pokemontcg.io/smp/SM125')
  })

  it('leaves valid URLs alone', async () => {
    const { repairStoredCardImage } = await import('../server/services/cardImageFallback.js')
    const ok = 'https://assets.tcgdex.net/en/base/base1/4/high.webp'
    expect(repairStoredCardImage('base1-4', ok)).toBe(ok)
  })
})

describe('Scrydex scans', () => {
  it('builds English and Japanese Scrydex ids from a TCGdex card', async () => {
    const { scrydexCandidates } = await import('../server/services/scrydexImageService.js')
    expect(scrydexCandidates('mep', '023', 'en')).toEqual(['mep-23', 'mep-023'])
    expect(scrydexCandidates('SM10', '007', 'ja')).toEqual(['sm10_ja-7', 'sm10_ja-007'])
  })

  it('serves catalog promos that only Scrydex has', () => {
    expect(ptcgFallbackImage('mep-023')).toEqual({
      imageUrl: 'https://images.scrydex.com/pokemon/mep-23/large',
      thumbnailUrl: 'https://images.scrydex.com/pokemon/mep-23/small',
    })
    expect(ptcgFallbackImage('svp-196')?.imageUrl).toContain('/svp-196/large')
  })
})
