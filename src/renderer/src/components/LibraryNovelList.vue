<script setup lang="ts">
import InputText from 'primevue/inputtext'
import VirtualScroller from 'primevue/virtualscroller'
import type { VirtualScrollerLazyEvent } from 'primevue/virtualscroller'
import type { LibraryNovelSummary } from '../../../shared/contracts'

defineProps<{
  novels: Array<LibraryNovelSummary | null>
  totalCount: number
  selectedKey: string
  searching: boolean
  rowHeight: number
  listHeight: string
}>()

const search = defineModel<string>('search', { required: true })
const multipleFilesOnly = defineModel<boolean>('multipleFilesOnly', { required: true })

const emit = defineEmits<{
  select: [novel: LibraryNovelSummary]
  lazyLoad: [event: VirtualScrollerLazyEvent]
}>()
</script>

<template>
  <section class="card library-novels" aria-label="Indexed novels">
    <div class="library-list-heading">
      <h3>Novels</h3>
      <InputText v-model="search" class="library-search" placeholder="Search title or file" aria-label="Search novels by title or file" />
    </div>
    <label class="library-multi-file-filter">
      <input v-model="multipleFilesOnly" type="checkbox" />
      <span>Show novels with more than one file</span>
    </label>
    <VirtualScroller
      v-if="totalCount > 0"
      :items="novels"
      :itemSize="rowHeight"
      :lazy="true"
      class="novel-list"
      :style="{ height: listHeight }"
      aria-label="Indexed novels"
      @lazy-load="emit('lazyLoad', $event)"
    >
      <template #item="{ item: novel }">
        <button
          v-if="novel"
          class="novel-choice"
          :class="{ active: selectedKey === novel.key }"
          :aria-current="selectedKey === novel.key ? 'true' : undefined"
          @click="emit('select', novel)"
        >
          <span class="novel-choice-title">{{ novel.title }}</span>
          <span class="novel-choice-count">
            {{ novel.files.length }} files
            <template v-if="novel.stateCounts.Completed"> · Completed {{ novel.stateCounts.Completed }}</template>
            <template v-if="novel.stateCounts.Sent"> · Sent {{ novel.stateCounts.Sent }}</template>
            <template v-if="novel.stateCounts.Downloaded"> · Downloaded {{ novel.stateCounts.Downloaded }}</template>
            <template v-if="novel.stateCounts.Old"> · Old {{ novel.stateCounts.Old }}</template>
            <template v-if="novel.stateCounts['Old Completed']"> · Old Completed {{ novel.stateCounts['Old Completed'] }}</template>
          </span>
          <span
            v-if="novel.coverage.duplicateNumberCount || novel.coverage.gapCount || novel.coverage.unverifiedCount || novel.coverage.rangeMismatchCount"
            class="novel-coverage-summary"
          >
            <template v-if="novel.coverage.gapCount">{{ novel.coverage.gapCount }} possible gaps</template>
            <template v-if="novel.coverage.duplicateNumberCount">
              <template v-if="novel.coverage.gapCount"> · </template>
              {{ novel.coverage.duplicateNumberCount }} duplicate chapter numbers
            </template>
            <template v-if="novel.coverage.unverifiedCount">
              <template v-if="novel.coverage.gapCount || novel.coverage.duplicateNumberCount"> · </template>
              {{ novel.coverage.unverifiedCount }} files need review
            </template>
            <template v-if="novel.coverage.rangeMismatchCount">
              <template v-if="novel.coverage.gapCount || novel.coverage.duplicateNumberCount || novel.coverage.unverifiedCount"> · </template>
              {{ novel.coverage.rangeMismatchCount }} range mismatch{{ novel.coverage.rangeMismatchCount === 1 ? '' : 'es' }}
            </template>
          </span>
        </button>
        <div v-else class="novel-choice novel-choice-placeholder" aria-hidden="true"></div>
      </template>
    </VirtualScroller>
    <p v-else class="empty-state">
      {{ searching ? 'Searching…' : 'No matching novels.' }}
    </p>
  </section>
</template>
