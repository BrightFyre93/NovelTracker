<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'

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
// The control that had focus when the dialog opened, so focus can go back to it.
let opener: HTMLElement | null = null

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableElements(): HTMLElement[] {
  return dialog.value ? [...dialog.value.querySelectorAll<HTMLElement>(FOCUSABLE)] : []
}

function focusInitialControl(): void {
  // Start on the safe choice (Cancel) rather than on scrollable content.
  const initial =
    dialog.value?.querySelector<HTMLElement>('[autofocus]') ?? focusableElements()[0]
  initial?.focus()
}

/** Keeps Tab and Shift+Tab inside the dialog while it is open. */
function trapTab(event: KeyboardEvent): void {
  const controls = focusableElements()
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (!first || !last) return
  const active = document.activeElement
  const outside = !dialog.value?.contains(active)
  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()
      focusInitialControl()
      return
    }
    const target = opener
    opener = null
    await nextTick()
    // A control that is now disabled (for example, busy with the action just confirmed) cannot take focus.
    if (target?.isConnected && !(target as HTMLButtonElement).disabled) target.focus()
  }
)

onMounted(() => {
  if (props.open) void nextTick(focusInitialControl)
})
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
