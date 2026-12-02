<script setup lang="ts">
import { nextTick, ref, type ComponentPublicInstance } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { useQueueViewContext } from './queueViewContext'

const props = defineProps<{ item: DiscoveryQueueItemSummary }>()

const {
  changeSourceUrl,
  sourceUrlForItem,
  refreshingId,
  retryingId,
  removingId,
  downloadActionId,
  clearing,
  batchQueueing
} = useQueueViewContext()

const editing = ref(false)
const draft = ref('')
const localError = ref('')
const saving = ref(false)
const urlInput = ref<ComponentPublicInstance | null>(null)
const editButton = ref<ComponentPublicInstance | null>(null)

const reviewed = (): boolean =>
  props.item.status === 'needs-review' || props.item.status === 'ready'

async function startEditing(): Promise<void> {
  draft.value = sourceUrlForItem(props.item)
  localError.value = ''
  editing.value = true
  await nextTick()
  const element = urlInput.value?.$el
  if (element instanceof HTMLInputElement) {
    element.focus()
    element.select()
  }
}

async function returnFocusToEditButton(): Promise<void> {
  await nextTick()
  const element = editButton.value?.$el
  if (element instanceof HTMLElement) element.focus()
}

function cancelEditing(): void {
  editing.value = false
  localError.value = ''
  void returnFocusToEditButton()
}

async function save(): Promise<void> {
  const url = draft.value.trim()
  if (!url) {
    localError.value = 'Enter the new starting URL.'
    return
  }
  if (url === sourceUrlForItem(props.item)) {
    localError.value = 'That is already the starting URL.'
    return
  }
  localError.value = ''
  saving.value = true
  try {
    if (await changeSourceUrl(props.item, url)) {
      editing.value = false
      void returnFocusToEditButton()
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Button
    v-if="!editing"
    ref="editButton"
    icon="pi pi-pencil"
    severity="secondary"
    text
    rounded
    size="small"
    :aria-label="`Change starting URL for ${item.title}`"
    title="Change the starting URL and rediscover chapters"
    :disabled="Boolean(refreshingId) || Boolean(retryingId) || Boolean(removingId) || Boolean(downloadActionId) || clearing.value || batchQueueing.value"
    @click="startEditing"
  />
  <div v-else class="queue-source-editor" role="group" :aria-label="`Change starting URL for ${item.title}`">
    <InputText
      :id="`source-url-${item.id}`"
      ref="urlInput"
      v-model="draft"
      class="queue-source-editor-input"
      type="url"
      :aria-label="`New starting URL for ${item.title}`"
      :aria-invalid="localError.length > 0"
      :aria-describedby="`source-url-help-${item.id}`"
      :disabled="saving"
      @keydown.enter.prevent="save"
      @keydown.esc.prevent="cancelEditing"
    />
    <Button
      icon="pi pi-check"
      size="small"
      severity="secondary"
      outlined
      :aria-label="`Apply new starting URL for ${item.title}`"
      title="Apply the new URL and rediscover chapters"
      :loading="saving"
      :disabled="saving"
      @click="save"
    />
    <Button
      icon="pi pi-times"
      size="small"
      severity="secondary"
      text
      :aria-label="`Cancel changing the starting URL for ${item.title}`"
      title="Cancel"
      :disabled="saving"
      @click="cancelEditing"
    />
    <p :id="`source-url-help-${item.id}`" class="help-text queue-source-editor-help" :role="localError ? 'alert' : undefined">
      <template v-if="localError">{{ localError }}</template>
      <template v-else-if="reviewed()">
        Applying this rediscovers the chapter list from the new URL. Your chapter selections carry over by chapter URL, and any differences are flagged for review.
      </template>
      <template v-else>Applying this scans the new URL for chapters.</template>
    </p>
  </div>
</template>

<style scoped>
.queue-source-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.queue-source-editor-input {
  flex: 1 1 22rem;
  min-width: 0;
}

.queue-source-editor-help {
  flex-basis: 100%;
  margin: 0;
}
</style>
