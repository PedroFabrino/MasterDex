import { useMemo, useState } from "react"
import { ArrowDownWideNarrow, ArrowUpNarrowWide, DollarSign } from "lucide-react"
import type { CollectedSlot, Pokemon } from "@/data/pokemon"
import { CardSlot } from "@/components/CardSlot"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useTranslation } from "@/i18n"
import { useTcgplayerPrices } from "@/hooks/useTcgplayerPrices"
import { formatUsd, rankBinderCardsByPrice, type PriceSortDirection } from "@/lib/priceRanking"

interface PriceRankingViewProps {
  collected: Record<number, CollectedSlot>
  onSlotClick: (pokemon: Pokemon) => void
}

export function PriceRankingView({ collected, onSlotClick }: PriceRankingViewProps) {
  const { t } = useTranslation()
  const [direction, setDirection] = useState<PriceSortDirection>("desc")
  const { prices, loading, error } = useTcgplayerPrices(collected, true)

  const entries = useMemo(
    () => rankBinderCardsByPrice(collected, prices, direction),
    [collected, prices, direction]
  )
  const pricedCount = entries.filter((e) => e.priceUsd !== null).length
  const totalUsd = entries.reduce((sum, e) => sum + (e.priceUsd ?? 0), 0)

  return (
    <main className="max-w-6xl mx-auto px-4 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
            <DollarSign className="size-5 text-emerald-400" />
            {t("priceRanking.title")}
          </h2>
          <p className="text-xs text-zinc-500 mt-1">{t("priceRanking.subtitle")}</p>
        </div>
        <div className="flex items-center gap-3">
          {loading && (
            <span className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Spinner className="size-3.5" />
              {t("priceRanking.loadingPrices")}
            </span>
          )}
          <span className="text-xs text-zinc-400">
            {t("priceRanking.summary", {
              priced: pricedCount,
              total: entries.length,
              value: formatUsd(totalUsd),
            })}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDirection((d) => (d === "desc" ? "asc" : "desc"))}
            className="h-8 border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 text-xs"
          >
            {direction === "desc" ? (
              <ArrowDownWideNarrow className="size-3.5" />
            ) : (
              <ArrowUpNarrowWide className="size-3.5" />
            )}
            {direction === "desc" ? t("priceRanking.sortHighToLow") : t("priceRanking.sortLowToHigh")}
          </Button>
        </div>
      </div>

      {error && (
        <p className="mb-4 text-xs text-rose-400">{t("priceRanking.loadError", { message: error })}</p>
      )}

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center">
          <p className="text-sm font-semibold text-zinc-300">{t("priceRanking.emptyTitle")}</p>
          <p className="text-xs text-zinc-500 mt-1">{t("priceRanking.emptyDescription")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {entries.map((entry, index) => (
            <div key={entry.pokemon.id} className="flex flex-col gap-1.5">
              <CardSlot pokemon={entry.pokemon} slot={entry.slot} onClick={() => onSlotClick(entry.pokemon)} />
              <div className="flex items-baseline justify-between gap-1 px-0.5">
                <span className="text-[11px] font-mono text-zinc-500">#{index + 1}</span>
                <span
                  className={
                    entry.priceUsd !== null
                      ? "text-sm font-bold text-emerald-300"
                      : "text-[11px] text-zinc-500"
                  }
                >
                  {entry.priceUsd !== null
                    ? formatUsd(entry.priceUsd)
                    : loading && !(entry.slot.tcgCard!.id in prices)
                    ? t("common.loading")
                    : t("priceRanking.noPrice")}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate px-0.5" title={entry.slot.tcgCard!.name}>
                {t("priceRanking.cardCaption", {
                  name: entry.slot.tcgCard!.name,
                  set: entry.slot.tcgCard!.setName || entry.slot.tcgCard!.id,
                })}
              </p>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
