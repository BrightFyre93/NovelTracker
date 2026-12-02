<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { TrackerNovel } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useTrackerNovelSearch } from '../composables/useTrackerNovelSearch'
import type { TrackerPickerSelection } from './trackerPickerTypes'

/**
 * The one tracker browser. By default each row has a button that picks it
 * (`choose`). With `multiple`, rows have checkboxes and the ticked rows are
 * reported through `update:selection` instead.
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

const loading = ref(true)
const novels = ref<TrackerNovel[]>([])
const sources = ref<Record<string, string>>({})
const selectedIds = ref<string[]>([])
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

onMounted(async () => {
  try {
    const result = await window.novelTracker.getTrackerNovels()
    if (!result.ok) {
      emit('failed', result.error)
      return
    }
    novels.value = result.value
    sources.value = Object.fromEntries(
      result.value.map((novel) => [
        novel.stableId,
        novel.sources.find((source) => source.valid)?.url ?? novel.sources[0]?.url ?? ''
      ])
    )
  } catch (error) {
    emit('failed', toMessage(error))
  } finally {
    loading.value = false
  }
})

function hasValidSource(novel: TrackerNovel): boolean {
  return novel.sources.some((source) => source.valid)
}

function isSelected(stableId: string): boolean {
  return selectedIds.value.includes(stableId)
}

function toggleSelection(stableId: string): void {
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

defineExpose({ clearSelection })
</script>

<template>
  <div class="tracker-picker">
    <div class="tracker-picker-heading">
      <div>
        <h4>{{ title }}</h4>
        <p>{{ description }}</p>
      </div>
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
    <InputText
      v-model="trackerSearch"
      class="full-input"
      placeholder="Search title, author, or alternate name"
      aria-label="Search the tracker"
    />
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
