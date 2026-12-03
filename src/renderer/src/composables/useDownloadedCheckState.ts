import { onMounted, onUnmounted, ref, watch } from 'vue'
import {
  MAX_SAVED_MATCHES,
  isSavedMatch,
  legacyStorageKey,
  storageKey,
  type ResultFilter,
  type SavedMatch,
  type StoredState
} from './downloadedCheckModel'
import type { DownloadedNovelMatch } from '../../../shared/contracts'

interface LegacySavedMatch {
  key: string
  url: string
  extractedName: string
  matchType: 'url' | 'name' | null
  matches: DownloadedNovelMatch[]
  checkedAt?: unknown
}

function isDownloadedNovelMatch(value: unknown): value is DownloadedNovelMatch {
  if (typeof value !== 'object' || value === null) return false
  const match = value as Record<string, unknown>
  return (
    typeof match.novelName === 'string' &&
    typeof match.sourceUrl === 'string' &&
    Array.isArray(match.localPaths) &&
    match.localPaths.every((path: unknown) => typeof path === 'string')
  )
}

function isLegacySavedMatch(value: unknown): value is LegacySavedMatch {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.key === 'string' &&
    typeof item.url === 'string' &&
    typeof item.extractedName === 'string' &&
    Array.isArray(item.matches) &&
    item.matches.every(isDownloadedNovelMatch) &&
    (item.matchType === null || item.matchType === 'url' || item.matchType === 'name')
  )
}

/**
 * What the Downloaded Novel Check page keeps: the typed text, the results, the
 * saved lookups, the filter, and their saving to local storage (and reading the
 * older storage format).
 */
export function useDownloadedCheckState() {
  const inputText = ref('')
  const results = ref<string[]>([])
  const savedMatches = ref<Record<string, SavedMatch>>({})
  const busy = ref(false)
  const error = ref('')
  const notice = ref('')
  const filter = ref<ResultFilter>('all')
  const grouped = ref(false)
  const rowLimits = ref<Record<string, number>>({})

  let persistTimer: ReturnType<typeof setTimeout> | undefined

  function loadSavedState(): void {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (
          typeof parsed === 'object' && parsed !== null &&
          (parsed as StoredState).version === 2 &&
          Array.isArray((parsed as StoredState).results) &&
          typeof (parsed as StoredState).cache === 'object'
        ) {
          const stored = parsed as StoredState
          const cache: Record<string, SavedMatch> = {}
          for (const [key, entry] of Object.entries(stored.cache ?? {})) {
            if (isSavedMatch(entry)) cache[key] = entry
          }
          savedMatches.value = cache
          results.value = stored.results.filter((key) => typeof key === 'string' && key in cache)
          // Keep what was typed, and how the list was filtered, when moving between pages.
          if (typeof stored.draft === 'string') inputText.value = stored.draft
          if (stored.filter === 'all' || stored.filter === 'found' || stored.filter === 'not-found') {
            filter.value = stored.filter
          }
          grouped.value = stored.grouped === true
          return
        }
      }
      const legacyRaw = localStorage.getItem(legacyStorageKey)
      if (!legacyRaw) return
      // Older versions saved one list that mixed the results with their matches.
      const legacy: unknown = JSON.parse(legacyRaw)
      if (!Array.isArray(legacy)) return
      const cache: Record<string, SavedMatch> = {}
      const keys: string[] = []
      for (const value of legacy as unknown[]) {
        if (isLegacySavedMatch(value)) {
          cache[value.key] = {
            key: value.key,
            url: value.url,
            extractedName: value.extractedName,
            matchType: value.matchType,
            matches: value.matches,
            checkedAt: typeof value.checkedAt === 'string' ? value.checkedAt : '',
            libraryScannedAt: ''
          }
          keys.push(value.key)
        }
      }
      savedMatches.value = cache
      results.value = keys
      persistNow()
      localStorage.removeItem(legacyStorageKey)
    } catch {
      savedMatches.value = {}
      results.value = []
      error.value = 'The saved results could not be read, so the check was reset.'
    }
  }

  function pruneSavedMatches(): void {
    const entries = Object.values(savedMatches.value)
    if (entries.length <= MAX_SAVED_MATCHES) return
    const shown = new Set(results.value)
    const shownEntries = entries.filter((entry) => shown.has(entry.key))
    const otherEntries = entries
      .filter((entry) => !shown.has(entry.key))
      .sort((left, right) => right.checkedAt.localeCompare(left.checkedAt))
      .slice(0, Math.max(0, MAX_SAVED_MATCHES - shownEntries.length))
    savedMatches.value = Object.fromEntries(
      [...shownEntries, ...otherEntries].map((entry) => [entry.key, entry])
    )
  }

  function persistNow(): void {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = undefined
    }
    try {
      pruneSavedMatches()
      const state: StoredState = {
        version: 2,
        results: results.value,
        cache: savedMatches.value,
        draft: inputText.value,
        filter: filter.value,
        grouped: grouped.value
      }
      localStorage.setItem(storageKey, JSON.stringify(state))
    } catch {
      error.value = 'The results could not be saved on this computer. They will be lost when you close the app.'
    }
  }

  function persistSoon(): void {
    if (persistTimer) clearTimeout(persistTimer)
    persistTimer = setTimeout(persistNow, 400)
  }

  onMounted(() => {
    loadSavedState()
    watch([inputText, filter, grouped], persistSoon)
  })

  onUnmounted(() => {
    persistNow()
  })

  return {
    inputText,
    results,
    savedMatches,
    busy,
    error,
    notice,
    filter,
    grouped,
    rowLimits,
    persistSoon
  }
}
