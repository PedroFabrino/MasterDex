import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrydexUrls, scrydexImageService } from './scrydexImageService.js'

/**
 * Card scans for TCGdex cards that TCGdex has no image for, taken from the
 * PokemonTCG dataset (images.pokemontcg.io), or from Scrydex for entries
 * written as "scrydex:{id}". Built by
 * server/scripts/syncPtcgImageFallback.ts.
 */
const PTCG_IMAGE_BASE = 'https://images.pokemontcg.io'

let fallbackMap: Record<string, string> | null = null

function loadFallbackMap(): Record<string, string> {
  if (fallbackMap) return fallbackMap
  try {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/ptcgImageFallback.json')
    fallbackMap = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, string>
  } catch (err) {
    console.warn('[cardImageFallback] Could not load ptcgImageFallback.json:', err)
    fallbackMap = {}
  }
  return fallbackMap
}

export function ptcgFallbackImage(cardId: string): { imageUrl: string; thumbnailUrl: string } | null {
  const map = loadFallbackMap()
  const imgPath = map[cardId] ?? map[encodeURIComponent(cardId)]
  if (!imgPath) return null
  if (imgPath.startsWith('scrydex:')) return scrydexUrls(imgPath.slice('scrydex:'.length))
  return {
    imageUrl: `${PTCG_IMAGE_BASE}/${imgPath}_hires.png`,
    thumbnailUrl: `${PTCG_IMAGE_BASE}/${imgPath}.png`,
  }
}

/** Returns the card with imageUrl filled from the fallback catalog when it has none. */
export function withFallbackImage<T extends { id: string; imageUrl?: string | null }>(card: T): T {
  if (card.imageUrl) return card
  const fallback = ptcgFallbackImage(card.id)
  return fallback ? { ...card, imageUrl: fallback.imageUrl } : card
}

/**
 * Older searches saved a guessed TCGdex URL without the series segment
 * (assets.tcgdex.net/{lang}/{set}/{number}/high.webp), which never resolves.
 * Swap it, or a missing URL, for the fallback scan when there is one.
 */
const GUESSED_TCGDEX_URL = /^https:\/\/assets\.tcgdex\.net\/[^/]+\/[^/]+\/[^/]+\/(high|low)\.(webp|png)$/

export function repairStoredCardImage(cardId: string | null | undefined, url: string | null | undefined): string | null {
  if (url && !GUESSED_TCGDEX_URL.test(url)) return url
  const fallback = cardId ? ptcgFallbackImage(cardId) : null
  return fallback?.imageUrl ?? url ?? null
}

/**
 * Like repairStoredCardImage, then asks Scrydex for a guessed URL that the
 * fallback catalog can't fix (e.g. a Japanese card saved before Scrydex support).
 */
export async function repairStoredCardImageAsync(
  cardId: string | null | undefined,
  url: string | null | undefined,
  language: string | null | undefined
): Promise<string | null> {
  const repaired = repairStoredCardImage(cardId, url)
  if (!cardId || (repaired && !GUESSED_TCGDEX_URL.test(repaired))) return repaired
  const cut = cardId.lastIndexOf('-')
  if (cut <= 0) return repaired
  const scan = await scrydexImageService.resolveCard(cardId.slice(0, cut), cardId.slice(cut + 1), language || 'en')
  return scan?.imageUrl ?? repaired
}
