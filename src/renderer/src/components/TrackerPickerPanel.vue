<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { TrackerCsvIssue, TrackerNovel } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useTrackerNovelSearch } from '../composables/useTrackerNovelSearch'
import type { TrackerPickerSelection } from './trackerPickerTypes'

/**
 * The one tracker browser. By default each row has a button that picks it
 * (`choose`). With `multiple`, rows have checkboxes and the ticked rows are
 * reported through `update:selection` instead. The list can be read again at
 * any time (the CSV may have been edited elsewhere); ticks and chosen sources
 * are kept for rows that are still there.
 */
const props = withDefaults(
  defineProps<{
    multiple?: boolean
    title?: string
    description?: string
  }>(),
  {
    multiple: false,
    title: 'Add from Tracker',
    description:
      'Browsing is local and read-only. Network requests start only when you choose Discover chapters.'
  }
)

const emit = defineEmits<{
  /** The chosen row and the source URL selected for it (may be empty). Single-pick mode. */
  choose: [novel: TrackerNovel, sourceUrl: string]
  /** The ticked rows and their chosen sources, whenever either changes. Multiple mode. */
  'update:selection': [selection: TrackerPickerSelection[]]
  close: []
  failed: [message: string]
}>()

const MAX_LISTED_ISSUES = 20

const loading = ref(true)
const refreshing = ref(false)
const novels = ref<TrackerNovel[]>([])
const issues = ref<TrackerCsvIssue[]>([])
const sources = ref<Record<string, string>>({})
const selectedIds = ref<string[]>([])
const droppedSelections = ref(0)
const { trackerSearch, filteredTrackerNovels } = useTrackerNovelSearch(() => novels.value)

const selection = computed<TrackerPickerSelection[]>(() =>
  selectedIds.value.flatMap((stableId) => {
    const novel = novels.value.find((candidate) => candidate.stableId === stableId)
    return novel ? [{ novel, sourceUrl: sources.value[stableId] ?? '' }] : []
  })
)

watch(selection, (value) => {
  if (props.multiple) emit('update:selection', value)
})

function defaultSource(novel: TrackerNovel): string {
  return novel.sources.find((source) => source.valid)?.url ?? novel.sources[0]?.url ?? ''
}

async function load(): Promise<void> {
  refreshing.value = true
  try {
    const result = await window.novelTracker.getTrackerNovels()
    if (!result.ok) {
      emit('failed', result.error)
      return
    }
    const previousSources = sources.value
    const nextSources: Record<string, string> = {}
    for (const novel of result.value.novels) {
      const previous = previousSources[novel.stableId]
      const stillOffered = previous !== undefined && novel.sources.some((source) => source.url === previous)
      nextSources[novel.stableId] = stillOffered ? previous : defaultSource(novel)
    }
    const known = new Set(result.value.novels.map((novel) => novel.stableId))
    const keptSelection = selectedIds.value.filter((id) => known.has(id))
    droppedSelections.value = selectedIds.value.length - keptSelection.length
    novels.value = result.value.novels
    issues.value = result.value.issues
    sources.value = nextSources
    selectedIds.value = keptSelection
  } catch (error) {
    emit('failed', toMessage(error))
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

onMounted(load)

function hasValidSource(novel: TrackerNovel): boolean {
  return novel.sources.some((source) => source.valid)
}

function isSelected(stableId: string): boolean {
  return selectedIds.value.includes(stableId)
}

function toggleSelection(stableId: string): void {
  droppedSelections.value = 0
  selectedIds.value = isSelected(stableId)
    ? selectedIds.value.filter((id) => id !== stableId)
    : [...selectedIds.value, stableId]
}

function choose(novel: TrackerNovel): void {
  emit('choose', novel, sources.value[novel.stableId] ?? '')
}

function clearSelection(): void {
  selectedIds.value = []
}

defineExpose({ clearSelection, reload: load })
</script>

<template>
  <div class="tracker-picker">
    <div class="tracker-picker-heading">
      <div>
        <h4>{{ title }}</h4>
        <p>{{ description }}</p>
      </div>
      <div>
        <Button
          icon="pi pi-refresh"
          title="Read the CSV again (use after editing it elsewhere)"
          aria-label="Read the tracker CSV again"
          severity="secondary"
          text
          rounded
          :loading="refreshing && !loading"
          :disabled="refreshing"
          @click="load"
        />
        <Button
          icon="pi pi-times"
          title="Close tracker picker"
          aria-label="Close tracker picker"
          severity="secondary"
          text
          rounded
          @click="emit('close')"
        />
      </div>
    </div>
    <InputText
      v-model="trackerSearch"
      class="full-input"
      placeholder="Search title, author, or alternate name"
      aria-label="Search the tracker"
    />
    <details v-if="issues.length" class="tracker-issues">
      <summary>
        {{ issues.length.toLocaleString() }} row{{ issues.length === 1 ? '' : 's' }} in the CSV skipped or flagged
      </summary>
      <ul>
        <li v-for="(issue, index) in issues.slice(0, MAX_LISTED_ISSUES)" :key="`${issue.rowNumber}-${issue.kind}-${index}`">
          Row {{ issue.rowNumber }} (line {{ issue.line }}): {{ issue.message }}
        </li>
      </ul>
      <p v-if="issues.length > MAX_LISTED_ISSUES" class="help-text">
        And {{ (issues.length - MAX_LISTED_ISSUES).toLocaleString() }} more.
      </p>
    </details>
    <p v-if="droppedSelections > 0" class="help-text" role="status">
      {{ droppedSelections.toLocaleString() }} ticked novel{{ droppedSelections === 1 ? ' is' : 's are' }} no longer in the CSV and {{ droppedSelections === 1 ? 'was' : 'were' }} unticked.
    </p>
    <div v-if="loading" class="help-text" role="status">Reading the configured CSV…</div>
    <div v-else class="tracker-results">
      <div v-for="novel in filteredTrackerNovels" :key="novel.stableId" class="tracker-row">
        <label v-if="multiple" class="tracker-select">
          <input
            type="checkbox"
            :checked="isSelected(novel.stableId)"
            :disabled="!hasValidSource(novel)"
            :aria-label="`Select ${novel.title}`"
            @change="toggleSelection(novel.stableId)"
          />
          <span class="tracker-title">
            <strong>{{ novel.title }}</strong>
            <span>{{ novel.author || 'Author unknown' }}<template v-if="novel.siteTitle && novel.siteTitle !== novel.title"> · {{ novel.siteTitle }}</template></span>
          </span>
        </label>
        <div v-else class="tracker-title">
          <strong>{{ novel.title }}</strong>
          <span>{{ novel.author || 'Author unknown' }}<template v-if="novel.siteTitle && novel.siteTitle !== novel.title"> · {{ novel.siteTitle }}</template></span>
        </div>
        <div class="tracker-source">
          <select
            v-if="novel.sources.length"
            v-model="sources[novel.stableId]"
            :aria-label="`Select source for ${novel.title}`"
          >
            <option v-for="source in novel.sources" :key="source.label" :value="source.url" :disabled="!source.valid">
              {{ source.label }}{{ source.valid ? '' : ' (invalid URL)' }}
            </option>
          </select>
          <span v-else class="help-text">No source URL</span>
          <Button
            v-if="!multiple"
            icon="pi pi-check"
            :title="novel.sources.length ? 'Use selected tracker source' : 'Use tracker details'"
            :aria-label="`${novel.sources.length ? 'Use selected tracker source' : 'Use tracker details'} for ${novel.title}`"
            size="small"
            severity="secondary"
            outlined
            @click="choose(novel)"
          />
        </div>
      </div>
      <p v-if="filteredTrackerNovels.length === 0" class="empty-state">
        {{ novels.length ? 'No matching tracker rows.' : 'No tracker rows loaded. Configure a CSV in Configuration.' }}
      </p>
      <p v-if="novels.length > filteredTrackerNovels.length" class="help-text">
        Showing up to 100 matches. Refine the search to find other rows.
      </p>
    </div>
  </div>
</template>
