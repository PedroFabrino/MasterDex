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
    expect(scrydexCandidates('S8b', '120', 'ja')).toEqual(['swsh8b_ja-120', 's8b_ja-120'])
    expect(scrydexCandidates('SV2a', '006', 'ja')).toEqual(['sv2a_ja-6', 'sv2a_ja-006'])
    expect(scrydexCandidates('E1', '071', 'ja')).toEqual(['ecard1_ja-71', 'ecard1_ja-071', 'e1_ja-71', 'e1_ja-071'])
  })

  it('serves catalog promos that only Scrydex has', () => {
    expect(ptcgFallbackImage('mep-023')).toEqual({
      imageUrl: 'https://images.scrydex.com/pokemon/mep-23/large',
      thumbnailUrl: 'https://images.scrydex.com/pokemon/mep-23/small',
    })
    expect(ptcgFallbackImage('svp-196')?.imageUrl).toContain('/svp-196/large')
  })
})

describe('repairStoredCardImageAsync', () => {
  it('uses the fallback catalog without a network call when it can', async () => {
    const { repairStoredCardImageAsync } = await import('../server/services/cardImageFallback.js')
    expect(await repairStoredCardImageAsync('smp-SM125', 'https://assets.tcgdex.net/en/smp/SM125/high.webp', 'en')).toContain('images.pokemontcg.io/smp/SM125')
    const ok = 'https://assets.tcgdex.net/en/base/base1/4/high.webp'
    expect(await repairStoredCardImageAsync('base1-4', ok, 'en')).toBe(ok)
  })
})

describe('GET /api/tcg/cards/:id/image', () => {
  it('returns a working scan for a card TCGdex has no image for', async () => {
    const { app } = await import('../server/app.js')
    const res = await app.request('/api/tcg/cards/swsh4.5sv-SV001/image?lang=en')
    expect(res.status).toBe(200)
    const body = (await res.json()) as any
    expect(body.imageUrl).toBe('https://images.pokemontcg.io/swsh45sv/SV001_hires.png')
  })

  it('returns the catalog scan for an English card', async () => {
    const { app } = await import('../server/app.js')
    const res = await app.request('/api/tcg/cards/swsh7-111/image')
    const body = (await res.json()) as any
    expect(body.imageUrl).toBe('https://assets.tcgdex.net/en/swsh/swsh7/111/high.webp')
  })
})

describe('Chinese cards', () => {
  it('look up the Japanese Scrydex scan, since Scrydex has no Chinese ones', async () => {
    const { ScrydexImageService } = await import('../server/services/scrydexImageService.js')
    const service = new ScrydexImageService()
    const tried: string[][] = []
    service.resolve = async (candidates: string[]) => {
      tried.push(candidates)
      return null
    }
    await service.resolveCard('S12a', '108', 'zh-tw')
    expect(tried[0][0]).toBe('swsh12a_ja-108')
  })
})
