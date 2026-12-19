/**
 * Card scans from Scrydex (images.scrydex.com), the image host behind the
 * PokemonTCG API. It covers promos, McDonald's sets and Japanese cards that
 * neither TCGdex nor the PokemonTCG dataset have.
 *
 * Scrydex answers every id with HTTP 200 and serves a card-back placeholder
 * for ids it doesn't know, so a scan only counts when its ETag differs from
 * the placeholder's.
 */
export const SCRYDEX_IMAGE_BASE = 'https://images.scrydex.com/pokemon'

export interface ScanUrls {
  imageUrl: string
  thumbnailUrl: string
}

export function scrydexUrls(scrydexId: string): ScanUrls {
  return {
    imageUrl: `${SCRYDEX_IMAGE_BASE}/${scrydexId}/large`,
    thumbnailUrl: `${SCRYDEX_IMAGE_BASE}/${scrydexId}/small`,
  }
}

/** "023" -> "23", "SV001" -> "SV1", "TG03" -> "TG3"; letters are kept as they are. */
function stripLeadingZeros(localId: string): string {
  const m = localId.match(/^([A-Za-z]*)0*(\d+)([A-Za-z]*)$/)
  return m ? `${m[1]}${m[2]}${m[3]}` : localId
}

/** Scrydex ids to try for a card: English "{set}-{number}", Japanese "{set}_ja-{number}". */
export function scrydexCandidates(setId: string, localId: string, language: string): string[] {
  const set = setId.toLowerCase()
  const numbers = [...new Set([stripLeadingZeros(localId), localId])]
  if (language !== 'ja') return numbers.map((n) => `${set}-${n}`)
  // Scrydex renames some Japanese sets: Sword & Shield "S*" -> "swsh*" (S8b -> swsh8b),
  // e-Card "E*" -> "ecard*" (E1 -> ecard1).
  const renamed = /^s(\d|p$)/.test(set) ? `swsh${set.slice(1)}` : /^e\d$/.test(set) ? `ecard${set.slice(1)}` : null
  const sets = renamed ? [renamed, set] : [set]
  return sets.flatMap((s) => numbers.map((n) => `${s}_ja-${n}`))
}

export class ScrydexImageService {
  private cache = new Map<string, ScanUrls | null>()
  private placeholderPrint = new Map<string, Promise<string | null>>()

  private async fingerprint(url: string): Promise<string | null> {
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4000) })
      if (!res.ok) return null
      // The ETag identifies the image; compressed responses drop Content-Length.
      const etag = res.headers.get('etag')?.replace(/^W\//, '')
      return etag || res.headers.get('content-length')
    } catch {
      return null
    }
  }

  /** Fingerprint of the card-back placeholder Scrydex serves for unknown ids ("en" or "ja"). */
  private getPlaceholderPrint(kind: 'en' | 'ja'): Promise<string | null> {
    let print = this.placeholderPrint.get(kind)
    if (!print) {
      const bogusId = kind === 'ja' ? 'masterdex-none_ja-0' : 'masterdex-none-0'
      print = this.fingerprint(`${SCRYDEX_IMAGE_BASE}/${bogusId}/large`)
      this.placeholderPrint.set(kind, print)
    }
    return print
  }

  /** First candidate id with a real scan, or null. */
  async resolve(candidates: string[]): Promise<ScanUrls | null> {
    for (const id of candidates) {
      if (this.cache.has(id)) {
        const hit = this.cache.get(id)
        if (hit) return hit
        continue
      }
      const placeholder = await this.getPlaceholderPrint(id.includes('_ja-') ? 'ja' : 'en')
      if (!placeholder) return null // Scrydex unreachable: don't cache a guess
      const print = await this.fingerprint(`${SCRYDEX_IMAGE_BASE}/${id}/large`)
      if (print === null) continue
      const found = print !== placeholder ? scrydexUrls(id) : null
      if (this.cache.size > 2000) {
        const first = this.cache.keys().next().value
        if (first) this.cache.delete(first)
      }
      this.cache.set(id, found)
      if (found) return found
    }
    return null
  }

  resolveCard(setId: string, localId: string, language: string): Promise<ScanUrls | null> {
    // Scrydex has no Chinese scans. Chinese Sword & Shield / SV prints share the Japanese
    // set codes and numbers (S8b-120, S12a-108), so the Japanese scan shows the same artwork.
    const scanLanguage = language.startsWith('zh') ? 'ja' : language
    return this.resolve(scrydexCandidates(setId, localId, scanLanguage))
  }
}

export const scrydexImageService = new ScrydexImageService()
