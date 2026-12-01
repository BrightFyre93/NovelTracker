<script setup lang="ts">
import type { LibraryFileRecord } from '../../../shared/contracts'
import type { LibraryCoverageWarning } from '../../../shared/libraryCoverage'

defineProps<{ warnings: LibraryCoverageWarning[] }>()
const emit = defineEmits<{ selectFile: [file: LibraryFileRecord] }>()

function chapterRangeLabel(start: number, end: number): string {
  return start === end ? String(start) : `${start}-${end}`
}
</script>

<template>
  <details v-if="warnings.length" class="coverage-warning-panel">
    <summary>Coverage warnings ({{ warnings.length }})</summary>
    <p class="coverage-warning-note">
      Gaps mean no chapter evidence was found between the neighboring numbers shown; they are not proof that a source chapter is missing. Beginning and ending gaps need a known source chapter list.
    </p>
    <ul class="coverage-warning-list">
      <li v-for="warning in warnings" :key="warning.key">
        <template v-if="warning.kind === 'gap'">
          <strong>Possible missing chapter(s) {{ chapterRangeLabel(warning.start, warning.end) }}</strong>
          <p>Evidence before the gap:</p>
          <button
            v-for="file in warning.before"
            :key="`before-${warning.key}-${file.id}`"
            class="warning-file-link"
            @click="emit('selectFile', file)"
          >
            {{ file.chapterNumbers.filter((chapter) => chapter <= warning.start - 1).slice(-1)[0] }} · {{ file.relativePath }}
          </button>
          <p>Evidence after the gap:</p>
          <button
            v-for="file in warning.after"
            :key="`after-${warning.key}-${file.id}`"
            class="warning-file-link"
            @click="emit('selectFile', file)"
          >
            {{ file.chapterNumbers.find((chapter) => chapter >= warning.end + 1) }} · {{ file.relativePath }}
          </button>
        </template>
        <template v-else-if="warning.kind === 'duplicate'">
          <strong>
            Chapter{{ warning.start === warning.end ? '' : 's' }}
            {{ chapterRangeLabel(warning.start, warning.end) }} appear in multiple files
          </strong>
          <button
            v-for="file in warning.files"
            :key="`${warning.key}-${file.id}`"
            class="warning-file-link"
            @click="emit('selectFile', file)"
          >
            {{ file.coverageConfidence }} · {{ file.relativePath }}
          </button>
        </template>
        <template v-else-if="warning.kind === 'unverified'">
          <strong>No chapter coverage verified · {{ warning.file.relativePath }}</strong>
          <p>{{ warning.explanation }}</p>
          <button class="warning-file-link" @click="emit('selectFile', warning.file)">Inspect this file</button>
        </template>
        <template v-else>
          <strong>
            Extracted chapter numbers {{ warning.chapters[0] }}<template v-if="warning.chapters.length > 1">–{{ warning.chapters[warning.chapters.length - 1] }}</template>
            fall outside the filename range {{ warning.file.filenameRange?.start }}–{{ warning.file.filenameRange?.end }}
          </strong>
          <p>These out-of-range numbers are excluded from gap and duplicate-number calculations. Check whether this file includes unrelated TOC entries or has a misleading filename.</p>
          <button class="warning-file-link" @click="emit('selectFile', warning.file)">{{ warning.file.relativePath }}</button>
        </template>
      </li>
    </ul>
  </details>
</template>
