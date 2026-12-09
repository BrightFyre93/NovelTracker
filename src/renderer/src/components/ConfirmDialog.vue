<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import { useDialogFocus } from '../composables/useDialogFocus'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmLabel?: string
    /** Button color: `danger` for destructive actions, `warning` for a risky but reversible one. */
    confirmSeverity?: 'danger' | 'warning'
  }>(),
  { confirmLabel: 'Confirm', confirmSeverity: 'danger' }
)
const emit = defineEmits<{ confirm: []; cancel: [] }>()

const dialog = ref<HTMLElement | null>(null)
// Starts on Cancel (the safe choice) rather than on scrollable content.
const { trapTab } = useDialogFocus(() => props.open, dialog)
</script>

<template>
  <div
    v-if="open"
    class="scan-overlay"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="confirm-dialog-title"
    aria-describedby="confirm-dialog-message"
    @keydown.esc="emit('cancel')"
    @keydown.tab="trapTab"
  >
    <section ref="dialog" class="scan-dialog">
      <h2 id="confirm-dialog-title">{{ title }}</h2>
      <p id="confirm-dialog-message" class="scan-message">{{ message }}</p>
      <slot />
      <div class="dialog-actions">
        <Button
          label="Cancel"
          severity="secondary"
          outlined
          autofocus
          @click="emit('cancel')"
        />
        <Button
          :label="confirmLabel"
          :severity="confirmSeverity"
          @click="emit('confirm')"
        />
      </div>
    </section>
  </div>
</template>
