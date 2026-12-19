import { useEffect, useMemo, useRef, useState } from "react"
import type { CollectedSlot } from "@/data/pokemon"
import { apiClient } from "@/lib/apiClient"

/**
 * Loads TCGplayer market prices (USD) for every card assigned in the binder.
 * Only cards not fetched yet are requested, so changing one slot fetches one price.
 */
export function useTcgplayerPrices(collected: Record<number, CollectedSlot>, enabled: boolean) {
  const [prices, setPrices] = useState<Record<string, number | null>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestedRef = useRef<Set<string>>(new Set())
  const inFlightRef = useRef(0)

  const cardIds = useMemo(() => {
    const ids = new Set<string>()
    for (const slot of Object.values(collected)) {
      if (slot?.tcgCard?.id) ids.add(slot.tcgCard.id)
    }
    return Array.from(ids).sort()
  }, [collected])

  const cardIdsKey = cardIds.join("|")

  useEffect(() => {
    if (!enabled) return
    const missing = cardIds.filter((id) => !requestedRef.current.has(id))
    if (missing.length === 0) return

    missing.forEach((id) => requestedRef.current.add(id))
    inFlightRef.current += 1
    setLoading(true)
    setError(null)
    apiClient
      .getTcgplayerPrices(missing)
      .then((fetched) => setPrices((prev) => ({ ...prev, ...fetched })))
      .catch((err: Error) => {
        missing.forEach((id) => requestedRef.current.delete(id))
        setError(err.message)
      })
      .finally(() => {
        inFlightRef.current -= 1
        if (inFlightRef.current === 0) setLoading(false)
      })
  }, [cardIdsKey, enabled])

  return { prices, loading, error }
}
