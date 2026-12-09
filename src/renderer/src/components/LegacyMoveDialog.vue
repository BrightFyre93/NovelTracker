<script setup lang="ts">
import { ref, watch } from 'vue'
import Button from 'primevue/button'
import { useDialogFocus } from '../composables/useDialogFocus'

interface MoveCandidate {
  previousFilename: string
  correction: { novelTitle?: string; chapterNumbers?: number[] }
}

const props = defineProps<{
  move: { newFilename: string; candidates: MoveCandidate[] } | null
}>()
const emit = defineEmits<{
  /** Index of the chosen candidate, or null to leave the file unchanged. */
  decide: [choice: number | null]
}>()

const choice = ref(0)
const dialog = ref<HTMLElement | null>(null)
// Focus starts on the selected older file, stays in the dialog, and returns to where it was.
const { trapTab } = useDialogFocus(() => props.move !== null, dialog, 'input[type="radio"]:checked')
watch(
  () => props.move,
  () => {
    choice.value = 0
  }
)

function details(candidate: MoveCandidate): string {
  return [
    candidate.correction.novelTitle ? `title: ${candidate.correction.novelTitle}` : '',
    candidate.correction.chapterNumbers
      ? `chapters: ${candidate.correction.chapterNumbers.join(', ')}`
      : ''
  ]
    .filter(Boolean)
    .join('; ')
}
</script>

<template>
  <div
    v-if="move"
    class="scan-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="legacy-move-title"
    aria-describedby="legacy-move-message"
    @keydown.esc="emit('decide', null)"
    @keydown.tab="trapTab"
  >
    <section ref="dialog" class="scan-dialog">
      <h2 id="legacy-move-title">Which correction belongs to this file?</h2>
      <p id="legacy-move-message" class="scan-message">
        “{{ move.newFilename }}” matches several older files. Choose the file whose saved correction should be transferred, or leave this file unchanged.
      </p>
      <div class="dialog-field" role="radiogroup" aria-label="Older files that match">
        <label v-for="(candidate, index) in move.candidates" :key="index" class="queue-status-option">
          <input v-model="choice" type="radio" name="legacy-move-choice" :value="index" />
          <span>
            {{ candidate.previousFilename }}
            <small v-if="details(candidate)">({{ details(candidate) }})</small>
          </span>
        </label>
      </div>
      <div class="dialog-actions">
        <Button label="Leave unchanged" severity="secondary" outlined @click="emit('decide', null)" />
        <Button label="Transfer this correction" @click="emit('decide', choice)" />
      </div>
    </section>
  </div>
</template>
