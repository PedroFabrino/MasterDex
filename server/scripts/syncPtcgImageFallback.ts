/**
 * Builds server/data/ptcgImageFallback.json: card scans for TCGdex cards that
 * TCGdex has no image for, matched against the open PokemonTCG dataset
 * (github.com/PokemonTCG/pokemon-tcg-data), whose scans live on images.pokemontcg.io.
 *
 * Cards the dataset doesn't have are then looked up on Scrydex
 * (images.scrydex.com) and stored as "scrydex:{id}".
 *
 * Usage:
 *   npx tsx server/scripts/syncPtcgImageFallback.ts [path/to/pokemon-tcg-data]
 * Without a path, set files are fetched from raw.githubusercontent.com.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TCGDEX_TO_PTCG_SET } from '../services/ptcgSetMap.js'
import { scrydexImageService, scrydexCandidates } from '../services/scrydexImageService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const baselinePath = path.resolve(__dirname, '../data/tcgdexSetCards.json')
const outputPath = path.resolve(__dirname, '../data/ptcgImageFallback.json')
const RAW_BASE = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en'

interface BaselineCard {
  id: string
  expansionId: string
  name: string
  imageUrl: string | null
}

interface PtcgCard {
  id: string
  name: string
  number: string
  images?: { small?: string; large?: string }
}

/** "SV001" -> "SV1", "085" -> "85", "77a" -> "77A", "!" -> "!" */
export function numberKey(raw: string): string {
  const m = raw.trim().toUpperCase().match(/^([A-Z]*)0*(\d+)([A-Z]*)$/)
  return m ? `${m[1]}${m[2]}${m[3]}` : raw.trim().toUpperCase()
}

/** Loose name key: case, accents, punctuation, "Basic " and "-EX" spacing are ignored. */
export function nameKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/^basic\s+/, '')
    .replace(/[^a-z0-9]/g, '')
}

/** Scrydex set ids for TCGdex sets the PokemonTCG dataset doesn't carry. */
const SCRYDEX_EXTRA_SETS: Record<string, string> = {
  '2023sv': 'mcd23',
  '2024sv': 'mcd24',
}

async function loadPtcgSet(setId: string, localDir?: string): Promise<PtcgCard[]> {
  if (localDir) {
    const file = path.join(localDir, 'cards', 'en', `${setId}.json`)
    return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as PtcgCard[]) : []
  }
  const res = await fetch(`${RAW_BASE}/${setId}.json`, { signal: AbortSignal.timeout(15000) })
  return res.ok ? ((await res.json()) as PtcgCard[]) : []
}

function imagePath(card: PtcgCard): string | null {
  const url = card.images?.large || card.images?.small
  const m = url?.match(/^https:\/\/images\.pokemontcg\.io\/(.+?)(?:_hires)?\.png$/)
  return m ? m[1] : null
}

async function main() {
  const localDir = process.argv[2]
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf-8')) as BaselineCard[]
  const missing = baseline.filter((c) => !c.imageUrl)

  const out: Record<string, string> = {}
  const unmatched: string[] = []
  const bySet = new Map<string, BaselineCard[]>()
  for (const c of missing) {
    const list = bySet.get(c.expansionId) || []
    list.push(c)
    bySet.set(c.expansionId, list)
  }

  for (const [tcgdexSet, cardsInSet] of bySet) {
    const ptcgSet = TCGDEX_TO_PTCG_SET[tcgdexSet]
    if (!ptcgSet) {
      unmatched.push(...cardsInSet.map((c) => c.id))
      continue
    }
    const ptcgCards = await loadPtcgSet(ptcgSet, localDir)
    const byNumber = new Map<string, PtcgCard[]>()
    const byName = new Map<string, PtcgCard[]>()
    for (const p of ptcgCards) {
      const nk = numberKey(p.number)
      byNumber.set(nk, [...(byNumber.get(nk) || []), p])
      const ak = nameKey(p.name)
      byName.set(ak, [...(byName.get(ak) || []), p])
    }

    for (const card of cardsInSet) {
      const localId = decodeURIComponent(card.id.slice(tcgdexSet.length + 1))
      const name = nameKey(card.name)
      // 1. Same collector number and same name
      let match = (byNumber.get(numberKey(localId)) || []).find((p) => nameKey(p.name) === name)
      // 2. Numbering differs between catalogs (e.g. Classic Collection): unique name in the set
      if (!match) {
        const named = byName.get(name) || []
        if (named.length === 1) match = named[0]
      }
      const img = match ? imagePath(match) : null
      if (img) out[card.id] = img
      else unmatched.push(card.id)
    }
  }

  // 3. Scrydex, for cards the PokemonTCG dataset doesn't have (promos, recent McDonald's, ...)
  const stillMissing = [...unmatched]
  unmatched.length = 0
  const byId = new Map(baseline.map((c) => [c.id, c]))
  for (let i = 0; i < stillMissing.length; i += 16) {
    const batch = stillMissing.slice(i, i + 16)
    await Promise.all(
      batch.map(async (id) => {
        const card = byId.get(id)!
        const localId = decodeURIComponent(id.slice(card.expansionId.length + 1))
        const sets = [...new Set([TCGDEX_TO_PTCG_SET[card.expansionId] || card.expansionId, SCRYDEX_EXTRA_SETS[card.expansionId]].filter(Boolean) as string[])]
        const candidates = sets.flatMap((set) => scrydexCandidates(set, localId, 'en'))
        const found = await scrydexImageService.resolve(candidates)
        const scrydexId = found?.imageUrl.match(/\/pokemon\/(.+)\/large$/)?.[1]
        if (scrydexId) out[id] = `scrydex:${scrydexId}`
        else unmatched.push(id)
      })
    )
  }

  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(outputPath, JSON.stringify(sorted, null, 0) + '\n')
  console.log(
    `[sync:ptcg-images] ${missing.length} cards without a TCGdex scan, ${Object.keys(out).length} matched, ${unmatched.length} still missing`
  )
  const unmatchedSets = new Map<string, number>()
  for (const id of unmatched) {
    const set = baseline.find((c) => c.id === id)?.expansionId || '?'
    unmatchedSets.set(set, (unmatchedSets.get(set) || 0) + 1)
  }
  console.log('[sync:ptcg-images] still missing by set:', Object.fromEntries(unmatchedSets))
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
