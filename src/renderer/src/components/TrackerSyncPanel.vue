<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Button from 'primevue/button'
import Message from 'primevue/message'
import type { TrackerSyncProposal } from '../../../shared/contracts'
import { useTrackerSync } from '../composables/useTrackerSync'
import ConfirmDialog from './ConfirmDialog.vue'

const emit = defineEmits<{ close: [] }>()

const {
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
} = useTrackerSync()

const confirmOpen = ref(false)
const allChecked = computed(
  () => proposals.value.length > 0 && checkedProposals.value.length === proposals.value.length
)

onMounted(review)

function gapText(proposal: TrackerSyncProposal): string {
  if (proposal.gaps.length === 0) return ''
  const ranges = proposal.gaps
    .map((gap) => (gap.from === gap.to ? `${gap.from}` : `${gap.from}–${gap.to}`))
    .join(', ')
  const more = proposal.gapCount > proposal.gaps.length ? ' and more' : ''
  return `Stops at ${proposal.proposed.toLocaleString()}: chapters ${ranges}${more} are missing, and the library reaches ${proposal.highestVerified.toLocaleString()}.`
}

async function confirmApply(): Promise<void> {
  confirmOpen.value = false
  await apply()
}

const confirmMessage = computed(
  () =>
    `Update ${checkedProposals.value.length.toLocaleString()} row${checkedProposals.value.length === 1 ? '' : 's'} in ${preview.value?.csvPath ?? 'the tracker CSV'}? ` +
    'Only Downloaded Through Chapter, Downloaded Set By and Edited At change in those rows. A copy of the CSV is kept first.'
)
</script>

<template>
  <section class="tracker-sync" aria-labelledby="tracker-sync-heading">
    <div class="tracker-sync-heading">
      <h4 id="tracker-sync-heading">Record downloads in the tracker CSV</h4>
      <div>
        <Button
          icon="pi pi-refresh"
          title="Review again against the current CSV and library"
          aria-label="Review again"
          severity="secondary"
          text
          rounded
          :loading="loading"
          :disabled="loading || applying"
          @click="review"
        />
        <Button
          icon="pi pi-times"
          title="Close"
          aria-label="Close the tracker sync review"
          severity="secondary"
          text
          rounded
          @click="emit('close')"
        />
      </div>
    </div>
    <p class="help-text">
      Windows can only raise a novel's Downloaded Through Chapter, and only through chapters the library proves are
      downloaded with none missing after the current value. Novels the library knows only from file names are never used.
      Nothing is written until you apply, and rows without a Stable ID are never changed.
    </p>

    <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
    <p v-if="loading && !preview" class="help-text" role="status">Reading the CSV and the library…</p>

    <template v-if="preview">
      <p class="help-text" role="status">
        {{ proposals.length.toLocaleString() }} change{{ proposals.length === 1 ? '' : 's' }} proposed ·
        {{ preview.upToDateCount.toLocaleString() }} already up to date ·
        {{ preview.skippedCount.toLocaleString() }} not changed ·
        {{ preview.unmatchedLibraryNovels.toLocaleString() }} library novel{{ preview.unmatchedLibraryNovels === 1 ? '' : 's' }} not in the CSV
      </p>

      <div v-if="proposals.length" class="tracker-sync-scroll" role="region" aria-label="Proposed changes" tabindex="0">
        <table class="tracker-sync-table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  :checked="allChecked"
                  aria-label="Select all proposed changes"
                  @change="setAll(!allChecked)"
                />
              </th>
              <th scope="col">Novel</th>
              <th scope="col">Downloaded through</th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="proposal in proposals" :key="proposal.stableId">
              <td>
                <input
                  type="checkbox"
                  :checked="isChecked(proposal.stableId)"
                  :aria-label="`Record ${proposal.proposed} chapters for ${proposal.name}`"
                  @change="toggle(proposal.stableId)"
                />
              </td>
              <td>
                <strong>{{ proposal.name }}</strong>
                <span class="tracker-sync-sub">Row {{ proposal.rowNumber }}</span>
              </td>
              <td class="tracker-sync-numbers">
                {{ proposal.current.toLocaleString() }} → <strong>{{ proposal.proposed.toLocaleString() }}</strong>
                <span class="tracker-sync-sub">now set by {{ proposal.setBy || 'nobody' }}</span>
              </td>
              <td>
                <span v-if="proposal.basis === 'name'" class="tracker-sync-warn">
                  Matched by name only: check “{{ proposal.libraryTitle }}” is the same novel.
                </span>
                <span v-if="gapText(proposal)" class="tracker-sync-sub">{{ gapText(proposal) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!loading" class="empty-state">The library has nothing new to record in this CSV.</p>

      <div v-if="proposals.length" class="tracker-sync-actions">
        <span class="help-text">
          {{ checkedProposals.length.toLocaleString() }} of {{ proposals.length.toLocaleString() }} selected. Applying also
          marks these rows as edited now, so the Android app's merge import takes them; if you changed the same novel on
          the phone after exporting, whichever edit is newer wins there.
        </span>
        <Button
          icon="pi pi-check"
          label="Apply"
          size="small"
          :loading="applying"
          :disabled="applying || loading || checkedProposals.length === 0"
          @click="confirmOpen = true"
        />
      </div>

      <details v-if="preview.skippedCount" class="tracker-sync-skipped">
        <summary>{{ preview.skippedCount.toLocaleString() }} novel{{ preview.skippedCount === 1 ? '' : 's' }} not changed, and why</summary>
        <ul>
          <li v-for="(skip, index) in preview.skipped" :key="`${skip.name}-${index}`">
            <strong>{{ skip.name }}</strong><template v-if="skip.rowNumber"> (row {{ skip.rowNumber }})</template>: {{ skip.message }}
          </li>
        </ul>
        <p v-if="preview.skippedCount > preview.skipped.length" class="help-text">
          And {{ (preview.skippedCount - preview.skipped.length).toLocaleString() }} more.
        </p>
      </details>
    </template>

    <Message v-if="result" severity="success" closable class="feedback" @close="result = null">
      Updated {{ result.applied.toLocaleString() }} row{{ result.applied === 1 ? '' : 's' }}.
      <template v-if="result.backupPath"> The previous CSV was kept at {{ result.backupPath }}.</template>
      <template v-if="result.csvChangedSinceReview"> The CSV had been changed by something else since you reviewed it; only rows that still matched were updated.</template>
      <template v-if="result.skipped.length"> {{ result.skipped.length.toLocaleString() }} change{{ result.skipped.length === 1 ? ' was' : 's were' }} not written: {{ result.skipped.map((skip) => `${skip.name} (${skip.message})`).join(' ') }}</template>
    </Message>

    <ConfirmDialog
      :open="confirmOpen"
      title="Update the tracker CSV?"
      :message="confirmMessage"
      confirm-label="Update CSV"
      confirm-severity="warning"
      @confirm="confirmApply"
      @cancel="confirmOpen = false"
    />
  </section>
</template>

<style scoped>
.tracker-sync {
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgb(127 127 127 / 0.3);
}

.tracker-sync-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tracker-sync-heading h4 {
  margin: 0;
}

.tracker-sync-scroll {
  max-height: 22rem;
  overflow-y: auto;
}

.tracker-sync-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.tracker-sync-table th,
.tracker-sync-table td {
  padding: 0.25rem 0.75rem 0.25rem 0;
  text-align: left;
  vertical-align: top;
}

.tracker-sync-table th {
  font-weight: 600;
  opacity: 0.75;
}

.tracker-sync-numbers {
  white-space: nowrap;
}

.tracker-sync-sub,
.tracker-sync-warn {
  display: block;
  font-size: 0.8rem;
  opacity: 0.8;
}

.tracker-sync-warn {
  opacity: 1;
}

.tracker-sync-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 0.5rem;
}

.tracker-sync-skipped {
  margin-top: 0.5rem;
  font-size: 0.85rem;
}
</style>
