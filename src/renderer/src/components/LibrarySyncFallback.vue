<script setup lang="ts">
defineProps<{ text: string }>()

function selectAll(event: Event): void {
  if (event.target instanceof HTMLTextAreaElement) event.target.select()
}
</script>

<template>
  <div class="library-note">
    <label class="field-label" for="download-sync-text">Download counts for the Android app</label>
    <textarea
      id="download-sync-text"
      class="queue-url-input"
      rows="8"
      readonly
      :value="text"
      @focus="selectAll"
    />
    <p class="help-text">Select all, copy, then paste it in the Android app: ⋮ menu, then "Update downloads from text…".</p>
  </div>
</template>
