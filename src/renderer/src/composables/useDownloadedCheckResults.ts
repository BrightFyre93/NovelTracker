import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { normalizeNovelLookupName } from '../../../shared/downloadedNovelLookup'
import {
  ROWS_PER_PAGE,
  filterOptions,
  groupDefinitions,
  splitUrls,
  type JobMatch,
  type ResultFilter,
  type ResultGroup,
  type ResultRow,
  type ResultState,
  type SavedMatch
} from './downloadedCheckModel'

export interface DownloadedCheckResultsDeps {
  inputText: Ref<string>
  results: Ref<string[]>
  savedMatches: Ref<Record<string, SavedMatch>>
  filter: Ref<ResultFilter>
  rowLimits: Ref<Record<string, number>>
  jobsByUrlKey: Readonly<Ref<Map<string, DiscoveryQueueItemSummary[]>>>
  jobsByNameKey: Readonly<Ref<Map<string, DiscoveryQueueItemSummary[]>>>
}

/** The rows the page shows: each result with its library and job matches, filtered, grouped and paged. */
export function useDownloadedCheckResults(deps: DownloadedCheckResultsDeps) {
  const filterElement = ref<HTMLDetailsElement | null>(null)

  const rows = computed<ResultRow[]>(() =>
    deps.results.value.flatMap((key) => {
      const entry = deps.savedMatches.value[key]
      if (!entry) return []
      const jobMatches: JobMatch[] = []
      const seen = new Set<string>()
      for (const job of deps.jobsByUrlKey.value.get(key) ?? []) {
        seen.add(job.id)
        jobMatches.push({ job, matchType: 'url' })
      }
      const nameKey = normalizeNovelLookupName(entry.extractedName)
      for (const job of nameKey ? deps.jobsByNameKey.value.get(nameKey) ?? [] : []) {
        if (!seen.has(job.id)) jobMatches.push({ job, matchType: 'name' })
      }
      const state: ResultState =
        entry.matchType !== null ? 'in-library' : jobMatches.length > 0 ? 'in-queue' : 'not-found'
      return [{ key, entry, jobMatches, state }]
    })
  )

  const notFoundRows = computed(() => rows.value.filter((row) => row.state === 'not-found'))
  const libraryCount = computed(() => rows.value.filter((row) => row.state === 'in-library').length)
  const queueOnlyCount = computed(() => rows.value.filter((row) => row.state === 'in-queue').length)
  const foundCount = computed(() => libraryCount.value + queueOnlyCount.value)

  const filteredRows = computed(() =>
    rows.value.filter((row) =>
      deps.filter.value === 'all'
        ? true
        : deps.filter.value === 'found'
          ? row.state !== 'not-found'
          : row.state === 'not-found'
    )
  )

  const groups = computed<ResultGroup[]>(() =>
    groupDefinitions.flatMap(({ state, label }) => {
      const groupRows = filteredRows.value.filter((row) => row.state === state)
      return groupRows.length > 0 ? [{ state, label, rows: groupRows }] : []
    })
  )

  const filterSummary = computed(
    () => filterOptions.find((option) => option.value === deps.filter.value)?.label ?? 'All results'
  )

  const enteredUrlCount = computed(() => splitUrls(deps.inputText.value).length)

  function countFor(value: ResultFilter): number {
    return value === 'all'
      ? rows.value.length
      : value === 'found'
        ? foundCount.value
        : notFoundRows.value.length
  }

  function visibleRows(key: string, list: ResultRow[]): ResultRow[] {
    return list.slice(0, deps.rowLimits.value[key] ?? ROWS_PER_PAGE)
  }

  function showMore(key: string, total: number): void {
    const current = deps.rowLimits.value[key] ?? ROWS_PER_PAGE
    deps.rowLimits.value = { ...deps.rowLimits.value, [key]: Math.min(current + ROWS_PER_PAGE, total) }
  }

  function selectFilter(value: ResultFilter): void {
    deps.filter.value = value
    deps.rowLimits.value = {}
    if (filterElement.value) filterElement.value.open = false
  }

  function closeFilterOnOutsideClick(event: PointerEvent): void {
    const element = filterElement.value
    if (element && event.target instanceof Node && !element.contains(event.target)) {
      element.open = false
    }
  }

  onMounted(() => {
    document.addEventListener('pointerdown', closeFilterOnOutsideClick)
  })

  onUnmounted(() => {
    document.removeEventListener('pointerdown', closeFilterOnOutsideClick)
  })

  return {
    filterElement,
    rows,
    notFoundRows,
    foundCount,
    filteredRows,
    groups,
    filterSummary,
    enteredUrlCount,
    countFor,
    visibleRows,
    showMore,
    selectFilter
  }
}
