import { computed, ref } from 'vue'
import type { TrackerSyncApplyResult, TrackerSyncPreview } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'

/**
 * Reviewing and applying the downloads the library can record in the tracker
 * CSV. Changes matched by the site page name start ticked; changes matched by
 * name alone start unticked, because that match needs the user's confirmation.
 */
export function useTrackerSync() {
  const preview = ref<TrackerSyncPreview | null>(null)
  const loading = ref(false)
  const applying = ref(false)
  const error = ref('')
  const result = ref<TrackerSyncApplyResult | null>(null)
  const checkedIds = ref<string[]>([])

  const proposals = computed(() => preview.value?.proposals ?? [])
  const checkedProposals = computed(() =>
    proposals.value.filter((proposal) => checkedIds.value.includes(proposal.stableId))
  )

  async function review(): Promise<void> {
    error.value = ''
    loading.value = true
    try {
      const response = await window.novelTracker.previewTrackerSync()
      if (!response.ok) {
        error.value = response.error
        preview.value = null
        checkedIds.value = []
        return
      }
      preview.value = response.value
      checkedIds.value = response.value.proposals
        .filter((proposal) => proposal.basis === 'slug')
        .map((proposal) => proposal.stableId)
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      loading.value = false
    }
  }

  function isChecked(stableId: string): boolean {
    return checkedIds.value.includes(stableId)
  }

  function toggle(stableId: string): void {
    checkedIds.value = isChecked(stableId)
      ? checkedIds.value.filter((id) => id !== stableId)
      : [...checkedIds.value, stableId]
  }

  function setAll(checked: boolean): void {
    checkedIds.value = checked ? proposals.value.map((proposal) => proposal.stableId) : []
  }

  async function apply(): Promise<void> {
    const current = preview.value
    if (!current || checkedProposals.value.length === 0 || applying.value) return
    error.value = ''
    result.value = null
    applying.value = true
    try {
      // Plain values only: a reactive (proxy) object cannot be sent across the IPC boundary.
      const { size, modifiedMs, sha256 } = current.fingerprint
      const response = await window.novelTracker.applyTrackerSync({
        fingerprint: { size, modifiedMs, sha256 },
        changes: checkedProposals.value.map((proposal) => ({
          stableId: proposal.stableId,
          expectedCurrent: proposal.current,
          newValue: proposal.proposed
        }))
      })
      if (!response.ok) {
        error.value = response.error
        return
      }
      result.value = response.value
    } catch (reason) {
      error.value = toMessage(reason)
      return
    } finally {
      applying.value = false
    }
    // Show what is left to do after the write.
    await review()
  }

  return {
    preview,
    loading,
    applying,
    error,
    result,
    proposals,
    checkedProposals,
    review,
    isChecked,
    toggle,
    setAll,
    apply
  }
}
