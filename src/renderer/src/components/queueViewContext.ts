import { inject, type InjectionKey } from 'vue'
import type {
  DiscoveryQueueItemSummary,
  FailedQueueChapter,
  SiteExtractionMode
} from '../../../shared/contracts'

type State<T> = Readonly<{ value: T }>

/**
 * Everything a queue job row needs from the Queue page: which actions are busy
 * and the actions themselves. The page provides it; QueueItemRow injects it, so
 * the row does not need dozens of props.
 */
export interface QueueViewContext {
  outputDirectory: State<string>
  downloadActionId: State<string>
  refreshingId: State<string>
  retryingId: State<string>
  removingId: State<string>
  cancelingDiscoveryId: State<string>
  browserOpeningId: State<string>
  browserRetryingId: State<string>
  browserReadyId: State<string>
  clearing: State<boolean>
  batchQueueing: State<boolean>
  batchAccepting: State<boolean>
  selectedQueueItemIds: State<string[]>
  expandedFailedChapterId: State<string>
  loadingFailedChapterId: State<string>
  failedChapterDetails: State<FailedQueueChapter[]>
  queuedItems: State<DiscoveryQueueItemSummary[]>

  isQueueItemSelectable(itemId: string): boolean
  toggleQueueItemSelection(itemId: string): void
  sourceHost(sourceUrl: string): string
  sourceUrlForItem(item: DiscoveryQueueItemSummary): string
  copySourceUrl(item: DiscoveryQueueItemSummary): Promise<void>
  effectiveRequestDelay(item: DiscoveryQueueItemSummary): string
  chaptersRemaining(item: DiscoveryQueueItemSummary): number | null
  estimatedTimeRemaining(item: DiscoveryQueueItemSummary): string | null
  parserModeForItem(item: DiscoveryQueueItemSummary): SiteExtractionMode
  isParserModeDirty(item: DiscoveryQueueItemSummary): boolean
  updateParserModeDraft(item: DiscoveryQueueItemSummary, event: Event): void
  hasQueueableChapters(item: DiscoveryQueueItemSummary): boolean
  toggleFailedChapterDetails(item: DiscoveryQueueItemSummary): Promise<void>

  refreshItem(item: DiscoveryQueueItemSummary, parserMode?: SiteExtractionMode): Promise<void>
  retryItem(item: DiscoveryQueueItemSummary): Promise<void>
  forceRetryItem(item: DiscoveryQueueItemSummary): Promise<void>
  openItemInBrowser(item: DiscoveryQueueItemSummary): Promise<void>
  retryItemWithBrowser(item: DiscoveryQueueItemSummary): Promise<void>
  cancelQueueDiscovery(item: DiscoveryQueueItemSummary): Promise<void>
  runDownloadAction(
    item: DiscoveryQueueItemSummary,
    action: 'retry' | 'pause' | 'resume' | 'cancel'
  ): Promise<void>
  recoverQueueItem(item: DiscoveryQueueItemSummary): Promise<void>
  repackageOffline(item: DiscoveryQueueItemSummary): Promise<void>
  saveAvailableChapters(item: DiscoveryQueueItemSummary): Promise<void>
  queueOneRecommendedEpub(item: DiscoveryQueueItemSummary): Promise<void>
  openQueueItem(item: DiscoveryQueueItemSummary): Promise<void>
  moveQueuedJob(
    item: DiscoveryQueueItemSummary,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ): Promise<void>
  acceptRecommendations(item: DiscoveryQueueItemSummary): Promise<void>
  /** Replaces the starting URL and rediscovers. Resolves true when the change was accepted. */
  changeSourceUrl(item: DiscoveryQueueItemSummary, url: string): Promise<boolean>
  /** The failed and omitted chapters of a job, or null (with the error shown) when they cannot be read. */
  loadMissingChapters(item: DiscoveryQueueItemSummary): Promise<FailedQueueChapter[] | null>
  removeItem(item: DiscoveryQueueItemSummary): Promise<void>
}

export const queueViewContextKey: InjectionKey<QueueViewContext> = Symbol('queueViewContext')

export function useQueueViewContext(): QueueViewContext {
  const context = inject(queueViewContextKey)
  if (!context) throw new Error('The Queue page context is missing.')
  return context
}
