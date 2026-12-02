import { ref, type Ref } from 'vue'

/** The user-visible success and error messages shared by the Queue page's parts. */
export interface QueueFeedback {
  error: Ref<string>
  notice: Ref<string>
}

/**
 * The "which action is running" flags of the Queue page. They are shared
 * between the per-job actions, the batch actions and the job rows, so they live
 * in one place instead of being re-declared in each composable.
 */
export function useQueueBusyState() {
  return {
    retryingId: ref(''),
    retryingAllDiscoveries: ref(false),
    browserOpeningId: ref(''),
    browserRetryingId: ref(''),
    browserReadyId: ref(''),
    cancelingDiscoveryId: ref(''),
    refreshingId: ref(''),
    removingId: ref(''),
    downloadActionId: ref(''),
    batchQueueing: ref(false),
    batchAccepting: ref(false),
    clearing: ref(false),
    clearingCompleted: ref(false)
  }
}

export type QueueBusyState = ReturnType<typeof useQueueBusyState>
