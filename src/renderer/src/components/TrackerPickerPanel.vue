<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { TrackerNovel } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useTrackerNovelSearch } from '../composables/useTrackerNovelSearch'

const emit = defineEmits<{
  /** The chosen row and the source URL selected for it (may be empty). */
  choose: [novel: TrackerNovel, sourceUrl: string]
  close: []
  failed: [message: string]
}>()

const loading = ref(true)
const novels = ref<TrackerNovel[]>([])
const sources = ref<Record<string, string>>({})
const { trackerSearch, filteredTrackerNovels } = useTrackerNovelSearch(() => novels.value)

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

function choose(novel: TrackerNovel): void {
  emit('choose', novel, sources.value[novel.stableId] ?? '')
}
</script>

<template>
  <div class="tracker-picker">
    <div class="tracker-picker-heading">
      <div>
        <h4>Add from Tracker</h4>
        <p>Browsing is local and read-only. Network requests start only when you choose Discover chapters.</p>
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
    <InputText v-model="trackerSearch" class="full-input" placeholder="Search title, author, or alternate name" aria-label="Search the tracker" />
    <div v-if="loading" class="help-text">Reading the configured CSV…</div>
    <div v-else class="tracker-results">
      <div v-for="novel in filteredTrackerNovels" :key="novel.stableId" class="tracker-row">
        <div class="tracker-title">
          <strong>{{ novel.title }}</strong>
          <span>{{ novel.author || 'Author unknown' }}<template v-if="novel.siteTitle && novel.siteTitle !== novel.title"> · {{ novel.siteTitle }}</template></span>
        </div>
        <div class="tracker-source">
          <select v-if="novel.sources.length" v-model="sources[novel.stableId]" aria-label="Select novel source">
            <option v-for="source in novel.sources" :key="source.label" :value="source.url" :disabled="!source.valid">
              {{ source.label }}{{ source.valid ? '' : ' (invalid URL)' }}
            </option>
          </select>
          <span v-else class="help-text">No source URL</span>
          <Button
            icon="pi pi-check"
            :title="novel.sources.length ? 'Use selected tracker source' : 'Use tracker details'"
            :aria-label="novel.sources.length ? 'Use selected tracker source' : 'Use tracker details'"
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
