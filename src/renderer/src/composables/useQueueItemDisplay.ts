import { onMounted, ref } from 'vue'
import { getDomainRequestDelayMs } from '../../../shared/domainRequestPreferences'
import { normalizeSiteHostname } from '../../../shared/siteExtractionPreferences'
import type {
  DiscoveryQueueItemSummary,
  DomainRequestDelayPreference,
  SiteExtractionMode
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'

/**
 * Read-only helpers a queue job row needs to describe itself (source host,
 * request delay, time remaining, parser choice), plus the few settings they
 * depend on, loaded once when the page opens.
 */
export function useQueueItemDisplay(onError: (message: string) => void) {
  const maxDownloads = ref(2)
  const outputDirectory = ref('')
  const domainRequestDelays = ref<DomainRequestDelayPreference[]>([])
  const parserModeDrafts = ref<Record<string, SiteExtractionMode>>({})

  onMounted(() => {
    void window.novelTracker
      .getSettings()
      .then((settings) => {
        maxDownloads.value = settings.maxSimultaneousDownloads
        outputDirectory.value = settings.outputDirectory
        domainRequestDelays.value = settings.domainRequestDelays
      })
      .catch((reason: unknown) => {
        onError(toMessage(reason))
      })
  })

  function sourceHost(sourceUrl: string): string {
    try {
      return new URL(sourceUrl).hostname
    } catch {
      return sourceUrl
    }
  }

  function sourceUrlForItem(item: DiscoveryQueueItemSummary): string {
    return item.downloadOptions?.sourceUrl || item.sourceUrl
  }

  function parserModeForItem(item: DiscoveryQueueItemSummary): SiteExtractionMode {
    return parserModeDrafts.value[item.id] ?? item.siteExtractionMode ?? 'automatic'
  }

  function isParserModeDirty(item: DiscoveryQueueItemSummary): boolean {
    return parserModeForItem(item) !== (item.siteExtractionMode ?? 'automatic')
  }

  function updateParserModeDraft(item: DiscoveryQueueItemSummary, event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return
    const value = event.currentTarget.value
    if (value !== 'automatic' && value !== 'generic-html' && value !== 'novelfull') return
    parserModeDrafts.value = { ...parserModeDrafts.value, [item.id]: value }
  }

  function clearParserModeDraft(itemId: string): void {
    const remainingDrafts = { ...parserModeDrafts.value }
    delete remainingDrafts[itemId]
    parserModeDrafts.value = remainingDrafts
  }

  function effectiveRequestDelay(item: DiscoveryQueueItemSummary): string {
    try {
      const hostname = normalizeSiteHostname(new URL(sourceUrlForItem(item)).hostname)
      return `${getDomainRequestDelayMs(hostname, domainRequestDelays.value).toLocaleString()} ms`
    } catch {
      return 'unknown'
    }
  }

  function chaptersRemaining(item: DiscoveryQueueItemSummary): number | null {
    if (!item.progress || item.progress.total <= 0) return null
    return Math.max(0, item.progress.total - item.progress.current)
  }

  function estimatedTimeRemaining(item: DiscoveryQueueItemSummary): string | null {
    const remaining = chaptersRemaining(item)
    if (remaining === null) return null

    let hostname: string
    try {
      hostname = normalizeSiteHostname(new URL(item.sourceUrl).hostname)
    } catch {
      return null
    }

    const requestDelayMs = getDomainRequestDelayMs(hostname, domainRequestDelays.value)
    const totalSeconds = Math.ceil((remaining * (requestDelayMs + 1000)) / 1000)
    if (totalSeconds < 60) return `~${totalSeconds} sec`

    const totalMinutes = Math.ceil(totalSeconds / 60)
    if (totalMinutes < 60) return `~${totalMinutes} min`
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return minutes > 0 ? `~${hours} hr ${minutes} min` : `~${hours} hr`
  }

  return {
    maxDownloads,
    outputDirectory,
    sourceHost,
    sourceUrlForItem,
    parserModeForItem,
    isParserModeDirty,
    updateParserModeDraft,
    clearParserModeDraft,
    effectiveRequestDelay,
    chaptersRemaining,
    estimatedTimeRemaining
  }
}
