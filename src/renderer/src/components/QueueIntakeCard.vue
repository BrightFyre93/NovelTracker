<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import type { DiscoveryQueueInput } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import type { QueueFeedback } from '../composables/useQueueBusyState'
import TrackerPickerPanel from './TrackerPickerPanel.vue'
import type { TrackerPickerSelection } from './trackerPickerTypes'

const props = defineProps<{
  feedback: QueueFeedback
}>()

const emit = defineEmits<{
  /** New jobs were added to the queue, so the page should reload its list. */
  added: []
}>()

const { error, notice } = props.feedback

const manualUrls = ref('')
const allowSeparateJobs = ref(false)
const adding = ref(false)
const trackerVisible = ref(false)
// The picker is created the first time it is opened (that is when the CSV is read), then only hidden.
const trackerOpened = ref(false)
const trackerSelection = ref<TrackerPickerSelection[]>([])
const trackerPanel = ref<InstanceType<typeof TrackerPickerPanel> | null>(null)

function toggleTrackerPicker(): void {
  trackerVisible.value = !trackerVisible.value
  if (!trackerVisible.value) return
  // The CSV may have been edited elsewhere while the picker was hidden, so read it again.
  if (trackerOpened.value) void trackerPanel.value?.reload()
  trackerOpened.value = true
}

function onPickerFailed(message: string): void {
  error.value = message
}

function parseManualUrls(): { inputs: DiscoveryQueueInput[]; invalidLines: string[] } {
  const inputs: DiscoveryQueueInput[] = []
  const invalidLines: string[] = []
  const lines = manualUrls.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  for (const line of lines) {
    try {
      const sourceUrl = new URL(line)
      if (
        (sourceUrl.protocol !== 'http:' && sourceUrl.protocol !== 'https:') ||
        sourceUrl.username ||
        sourceUrl.password
      ) {
        throw new Error('Unsupported URL')
      }
      inputs.push({
        title: sourceUrl.hostname,
        author: '',
        sourceUrl: sourceUrl.href,
        origin: 'manual',
        separateJob: allowSeparateJobs.value
      })
    } catch {
      invalidLines.push(line)
    }
  }
  return { inputs, invalidLines }
}

function trackerInputs(csvPath: string): { inputs: DiscoveryQueueInput[]; rejectedTitles: string[] } {
  const inputs: DiscoveryQueueInput[] = []
  const rejectedTitles: string[] = []
  for (const { novel, sourceUrl } of trackerSelection.value) {
    const source = novel.sources.find((candidate) => candidate.url === sourceUrl)
    if (!source || !source.valid) {
      rejectedTitles.push(novel.title)
      continue
    }
    inputs.push({
      title: novel.siteTitle || novel.title,
      author: novel.author,
      sourceUrl: source.url,
      origin: 'tracker',
      separateJob: allowSeparateJobs.value,
      trackerRow: {
        stableId: novel.stableId,
        rowNumber: novel.rowNumber,
        title: novel.title,
        alternativeNames: novel.alternativeNames,
        csvPath
      }
    })
  }
  return { inputs, rejectedTitles }
}

async function addToQueue(): Promise<void> {
  error.value = ''
  notice.value = ''
  adding.value = true
  try {
    const manual = parseManualUrls()
    let csvPath = ''
    if (trackerSelection.value.length > 0) {
      csvPath = (await window.novelTracker.getSettings()).trackerCsvPath
    }
    const tracker = trackerInputs(csvPath)
    const inputs = [...manual.inputs, ...tracker.inputs]
    const rejectedRows = tracker.rejectedTitles

    if (inputs.length === 0) {
      error.value = rejectedRows.length
        ? `No usable source URL is selected for: ${rejectedRows.join(', ')}.`
        : 'Enter one or more valid URLs or select tracker novels with a valid source.'
      return
    }

    const result = await window.novelTracker.addDiscoveryQueueItems(inputs)
    if (!result.ok) {
      error.value = result.error
      return
    }
    emit('added')
    const duplicateCount = inputs.length - result.value.length
    const separateJobCount = result.value.filter((item) => item.separateJob).length
    const summary = result.value.length
      ? `Added ${result.value.length} item${result.value.length === 1 ? '' : 's'} for live discovery.`
      : 'All selected sources are already in the queue.'
    const duplicateSummary =
      duplicateCount > 0
        ? `${duplicateCount} duplicate source${duplicateCount === 1 ? '' : 's'} skipped.`
        : ''
    const separateSummary =
      separateJobCount > 0
        ? `${separateJobCount} added as separate job${separateJobCount === 1 ? '' : 's'}.`
        : ''
    notice.value = [summary, duplicateSummary, separateSummary].filter(Boolean).join(' ')
    if (rejectedRows.length > 0) {
      notice.value += ` No valid source selected for: ${rejectedRows.join(', ')}.`
    }
    manualUrls.value = manual.invalidLines.join('\n')
    trackerPanel.value?.clearSelection()
    trackerVisible.value = false
  } catch (reason) {
    error.value = toMessage(reason)
  } finally {
    adding.value = false
  }
}
</script>

<template>
  <section class="card queue-intake" aria-labelledby="queue-intake-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">ADD NOVELS</p>
        <h3 id="queue-intake-heading">Queue sources for discovery</h3>
      </div>
      <Button
        :icon="trackerVisible ? 'pi pi-chevron-up' : 'pi pi-list'"
        :title="trackerVisible ? 'Hide tracker selection' : 'Add from tracker'"
        :aria-label="trackerVisible ? 'Hide tracker selection' : 'Add from tracker'"
        severity="secondary"
        outlined
        :aria-expanded="trackerVisible"
        :aria-controls="trackerOpened ? 'tracker-picker' : undefined"
        @click="toggleTrackerPicker"
      />
    </div>

    <label class="field-label" for="queue-urls">Add by URL</label>
    <textarea
      id="queue-urls"
      v-model="manualUrls"
      class="queue-url-input"
      rows="4"
      placeholder="https://example.com/novel-one&#10;https://example.com/novel-two"
      :disabled="adding"
      aria-describedby="queue-urls-help"
    />
    <p id="queue-urls-help" class="help-text">Paste one HTTP or HTTPS URL per line. Duplicate source URLs are skipped by default.</p>
    <label class="queue-separate-job">
      <input v-model="allowSeparateJobs" type="checkbox" :disabled="adding" />
      <span>Allow duplicate sources as separate jobs</span>
    </label>

    <TrackerPickerPanel
      v-if="trackerOpened"
      v-show="trackerVisible"
      id="tracker-picker"
      ref="trackerPanel"
      multiple
      title="Select tracker novels"
      description="CSV access is read-only. Source requests begin only after adding selections to the queue."
      @update:selection="trackerSelection = $event"
      @close="trackerVisible = false"
      @failed="onPickerFailed"
    />

    <div class="queue-add-row">
      <span class="help-text" role="status">{{ trackerSelection.length }} tracker novels selected</span>
      <Button
        icon="pi pi-plus"
        title="Add selected novels and URLs to queue"
        aria-label="Add selected novels and URLs to queue"
        :loading="adding"
        :disabled="adding || (trackerSelection.length === 0 && !manualUrls.trim())"
        @click="addToQueue"
      />
    </div>
    <slot />
  </section>
</template>
