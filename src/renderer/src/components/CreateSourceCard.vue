<script setup lang="ts">
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { TrackerNovel } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useBrowserAssist } from '../composables/useBrowserAssist'
import { useCreateSession } from '../composables/useCreateSession'
import { useDownloadStore } from '../stores/download'
import ConfirmDialog from './ConfirmDialog.vue'
import TrackerPickerPanel from './TrackerPickerPanel.vue'

const store = useDownloadStore()
const { url, busy, parserName } = storeToRefs(store)
const { chapterSearch, trackerVisible, flushQueueSelectionSave, resetDiscoverySourceState } =
  useCreateSession()
const {
  browserBusy,
  browserAssistOpen,
  browserDiscoveryRunning,
  browserPageTitle,
  browserAssistUrl,
  confirmClearBrowser,
  openBrowserForVerification,
  discoverWithBrowser,
  cancelBrowserDiscovery,
  clearBrowserData
} = useBrowserAssist(chapterSearch)
// True while a plain discovery runs, so the status line does not also show while a job is queued.
const discovering = ref(false)

async function discover(): Promise<void> {
  store.error = ''
  store.success = ''
  store.busy = true
  discovering.value = true
  try {
    const result = await window.novelTracker.discover(store.url)
    if (!result.ok) {
      store.error = result.error
      return
    }
    chapterSearch.value = ''
    store.applyDiscovery(result.value)
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    store.busy = false
    discovering.value = false
  }
}

function openTrackerPicker(): void {
  store.error = ''
  trackerVisible.value = true
}

function handleTrackerFailure(message: string): void {
  store.error = message
}

async function chooseTrackerNovel(novel: TrackerNovel, chosenUrl: string): Promise<void> {
  const chosenSource = novel.sources.find((candidate) => candidate.url === chosenUrl)
  if (chosenSource && !chosenSource.valid) {
    store.error = 'This tracker row has an invalid URL. Enter a valid URL manually.'
    return
  }

  if (!(await flushQueueSelectionSave())) return
  let csvPath = ''
  try {
    csvPath = (await window.novelTracker.getSettings()).trackerCsvPath
  } catch (reason) {
    store.error = toMessage(reason)
    return
  }
  resetDiscoverySourceState()
  store.title = novel.siteTitle || novel.title
  store.author = novel.author
  store.url = chosenUrl
  store.trackerRow = {
    stableId: novel.stableId,
    rowNumber: novel.rowNumber,
    title: novel.title,
    csvPath
  }
  store.trackerSourceUrl = chosenUrl
  store.error = chosenUrl ? '' : 'This tracker row has no source URL. Enter a URL manually.'
  store.success = ''
  trackerVisible.value = false
}
</script>

<template>
  <section class="card source-card" aria-labelledby="source-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">STEP 1</p>
        <h3 id="source-heading">Find chapters</h3>
      </div>
    </div>
    <label class="field-label" for="source-url">Novel page or direct chapter URL</label>
    <div class="url-row">
      <InputText
        id="source-url"
        v-model="url"
        class="url-input"
        :disabled="busy || browserBusy"
        placeholder="https://example.com/novel"
        autocomplete="url"
        @keydown.enter="discover"
      />
      <Button
        icon="pi pi-search"
        title="Discover chapters"
        aria-label="Discover chapters"
        :loading="busy"
        :disabled="busy || !url.trim()"
        @click="discover"
      />
    </div>
    <p v-if="discovering || browserDiscoveryRunning" class="help-text" role="status">
      {{ discovering ? 'Looking for chapters…' : 'Reading the chapter list with the browser…' }}
    </p>
    <div class="browser-assist-actions">
      <Button
        icon="pi pi-external-link"
        title="Open verification browser"
        aria-label="Open verification browser"
        severity="secondary"
        outlined
        :loading="browserBusy && !busy"
        :disabled="busy || browserBusy || !url.trim()"
        @click="openBrowserForVerification"
      />
      <Button
        icon="pi pi-globe"
        :title="browserAssistOpen && browserAssistUrl === url.trim() ? 'Discover using browser' : 'Open browser for discovery'"
        :aria-label="browserAssistOpen && browserAssistUrl === url.trim() ? 'Discover using browser' : 'Open browser for discovery'"
        severity="secondary"
        outlined
        :loading="browserBusy && busy"
        :disabled="busy || browserBusy || !url.trim()"
        @click="discoverWithBrowser"
      />
      <Button
        v-if="browserDiscoveryRunning"
        icon="pi pi-times"
        title="Cancel browser discovery"
        aria-label="Cancel browser discovery"
        severity="danger"
        text
        @click="cancelBrowserDiscovery"
      />
      <Button
        icon="pi pi-trash"
        title="Clear browser session"
        aria-label="Clear browser session"
        severity="secondary"
        text
        :disabled="busy || browserBusy"
        @click="confirmClearBrowser = true"
      />
    </div>
    <p class="help-text">
      Browser-assisted mode opens visible Chromium for manual sign-in, consent, or verification. If it is not already open for this URL, clicking the browser button opens it; complete verification yourself, then click again to discover. Site cookies stay in the browser and are not copied to the HTTP client.
      <template v-if="browserAssistOpen"> Browser ready<template v-if="browserPageTitle">: {{ browserPageTitle }}</template>.</template>
    </p>
    <div class="tracker-picker-toggle">
      <Button
        icon="pi pi-list"
        title="Browse tracker CSV"
        aria-label="Browse tracker CSV"
        severity="secondary"
        text
        size="small"
        :disabled="busy"
        @click="openTrackerPicker"
      />
    </div>
    <TrackerPickerPanel
      v-if="trackerVisible"
      @choose="chooseTrackerNovel"
      @close="trackerVisible = false"
      @failed="handleTrackerFailure"
    />
    <p v-if="parserName.startsWith('NovelFull')" class="help-text">
      {{ parserName }} index pages are collected in reading order. Chapter text is fetched when the queued job runs.
    </p>
  </section>

  <ConfirmDialog
    :open="confirmClearBrowser"
    title="Clear browser session?"
    message="Saved browser cookies and site data for NovelTracker will be removed. Other app settings are not changed."
    confirm-label="Clear session"
    @confirm="clearBrowserData"
    @cancel="confirmClearBrowser = false"
  />
</template>
