<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import type { DiscoveryQueueItem, LibraryOperation } from '../../shared/contracts'
import { toMessage } from '../../shared/errors'
import ConfigurationView from './components/ConfigurationView.vue'
import CreateView from './components/CreateView.vue'
import DownloadedCheckView from './components/DownloadedCheckView.vue'
import LibraryActivityCard from './components/LibraryActivityCard.vue'
import LibraryScanOverlay from './components/LibraryScanOverlay.vue'
import LibraryView from './components/LibraryView.vue'
import QueueView from './components/QueueView.vue'
import { applyAppTheme } from './composables/useAppTheme'
import { useCreateSession } from './composables/useCreateSession'
import { useDownloadStore } from './stores/download'
import { useLibraryStore } from './stores/library'

type ViewName = 'create' | 'queue' | 'library' | 'downloaded-check' | 'configuration'

const store = useDownloadStore()
const libraryState = useLibraryStore()
const { scanning: libraryScanning } = storeToRefs(libraryState)
const { openQueueItem: loadQueueItem } = useCreateSession()

const activeView = ref<ViewName>('create')
const libraryOperations = ref<LibraryOperation[]>([])

const navigation: Array<{ view: ViewName; label: string }> = [
  { view: 'create', label: 'Prepare EPUB' },
  { view: 'queue', label: 'Queue' },
  { view: 'library', label: 'Library' },
  { view: 'downloaded-check', label: 'Novel Check' },
  { view: 'configuration', label: 'Configuration' }
]

let removeLibraryOperationsListener: (() => void) | undefined

onMounted(() => {
  removeLibraryOperationsListener = window.novelTracker.onLibraryOperationsUpdate((operations) => {
    libraryOperations.value = operations
  })
  void window.novelTracker
    .getLibraryOperations()
    .then((operations) => {
      libraryOperations.value = operations
    })
    .catch((reason: unknown) => {
      store.error = toMessage(reason)
    })
  void window.novelTracker
    .getSettings()
    .then((settings) => applyAppTheme(settings.appTheme))
    .catch((reason: unknown) => {
      store.error = toMessage(reason)
    })
})

onUnmounted(() => {
  removeLibraryOperationsListener?.()
})

/** Opens a queued job for review on the Prepare EPUB page. */
async function openQueueItem(item: DiscoveryQueueItem): Promise<void> {
  if (await loadQueueItem(item)) activeView.value = 'create'
}
</script>

<template>
  <div class="app-frame">
    <main class="shell" :inert="libraryScanning">
      <header class="topbar">
        <div class="brand-mark" aria-hidden="true">N</div>
        <div>
          <p class="eyebrow">NOVEL TRACKER</p>
          <h1>EPUB Builder</h1>
        </div>
        <nav class="main-navigation" aria-label="Main navigation">
          <button
            v-for="entry in navigation"
            :key="entry.view"
            :class="{ active: activeView === entry.view }"
            @click="activeView = entry.view"
          >
            {{ entry.label }}
          </button>
        </nav>
      </header>

      <LibraryActivityCard v-if="activeView === 'library'" :operations="libraryOperations" />

      <CreateView
        v-if="activeView === 'create'"
        @queued="activeView = 'queue'"
        @open-configuration="activeView = 'configuration'"
      />
      <QueueView v-else-if="activeView === 'queue'" @open-item="openQueueItem" />
      <LibraryView v-else-if="activeView === 'library'" @open-configuration="activeView = 'configuration'" />
      <DownloadedCheckView v-else-if="activeView === 'downloaded-check'" />
      <ConfigurationView v-else @theme-changed="applyAppTheme" />
    </main>
    <LibraryScanOverlay v-if="libraryScanning" />
  </div>
</template>
