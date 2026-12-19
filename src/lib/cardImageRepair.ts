import { apiClient } from "@/lib/apiClient"

/**
 * Saved collection slots keep the image link they were picked with. When that
 * link breaks (an old guessed TCGdex URL, a source that moved), ask the server
 * for a working scan. One request per card per page load.
 */
const pending = new Map<string, Promise<string | null>>()

export function resolveFreshCardImage(cardId: string, language = "en"): Promise<string | null> {
  const key = `${cardId}|${language}`
  let request = pending.get(key)
  if (!request) {
    request = apiClient.resolveCardImage(cardId, language).catch(() => null)
    pending.set(key, request)
  }
  return request
}
