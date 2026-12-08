<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import { toMessage } from '../../../shared/errors'

const emit = defineEmits<{
  done: [message: string]
  failed: [message: string]
}>()

const saving = ref(false)

async function saveReport(): Promise<void> {
  saving.value = true
  try {
    const result = await window.novelTracker.exportDiagnostics()
    if (!result.ok) {
      emit('failed', result.error)
      return
    }
    // A null path means the save dialog was cancelled, which needs no message.
    if (result.value.path) {
      emit('done', `Saved the diagnostics report to ${result.value.path}. Read it before you share it.`)
    }
  } catch (reason) {
    emit('failed', toMessage(reason))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card" aria-labelledby="diagnostics-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">TROUBLESHOOTING</p>
        <h3 id="diagnostics-heading">Diagnostics</h3>
      </div>
      <Button
        icon="pi pi-download"
        label="Save diagnostics report"
        severity="secondary"
        outlined
        :loading="saving"
        :disabled="saving"
        @click="saveReport"
      />
    </div>
    <p class="help-text">
      Saves a text file you can read and share when something goes wrong: app and system versions, your settings, how many
      jobs are in each state, which recent jobs failed (site names only), and the latest lines of the app's log. Passwords,
      tokens and cookies, your Windows account name and web address details after the “?” are removed. Nothing is uploaded; the file is
      saved only where you choose.
    </p>
  </section>
</template>
