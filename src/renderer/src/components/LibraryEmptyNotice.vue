<script setup lang="ts">
import Message from 'primevue/message'

defineProps<{
  backupDate: string | null
  libraryRoot: string
}>()
</script>

<template>
  <Message severity="info" :closable="false" class="feedback">
    {{ backupDate
      ? 'No current index is loaded. Restore the saved backup or rebuild the index from the configured library root.'
      : libraryRoot
        ? 'Your library root is configured. Scan it to build the index; the scan will not move or modify files.'
        : 'Go to Configuration and set a historical library root, then scan it here. The scan will not move or modify files.' }}
  </Message>
</template>
