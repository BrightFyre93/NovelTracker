<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Button from 'primevue/button'
import Message from 'primevue/message'
import type { AppSettings } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import {
  DEFAULT_DISCOVERY_FRESHNESS_HOURS,
  DEFAULT_DOWNLOAD_RETRY_ATTEMPTS,
  DEFAULT_EPUB_CSS,
  DEFAULT_HTTP_CONNECT_TIMEOUT_MS,
  DEFAULT_HTTP_RESPONSE_READ_TIMEOUT_MS,
  DEFAULT_MAX_SIMULTANEOUS_CHAPTERS_PER_NOVEL,
  DEFAULT_MAX_SIMULTANEOUS_DISCOVERIES,
  DEFAULT_MAX_SIMULTANEOUS_DOWNLOADS
} from '../../../shared/constants'
import { DEFAULT_EPUB_OUTPUT_PREFERENCES } from '../../../shared/epubOutputOptions'
import ConfigurationDiagnostics from './ConfigurationDiagnostics.vue'
import ConfigurationEpubDefaults from './ConfigurationEpubDefaults.vue'
import ConfigurationLibraryScan from './ConfigurationLibraryScan.vue'
import ConfigurationPaths from './ConfigurationPaths.vue'
import ConfigurationQueueSettings from './ConfigurationQueueSettings.vue'
import ConfigurationSiteRules from './ConfigurationSiteRules.vue'

const emit = defineEmits<{
  themeChanged: [theme: AppSettings['appTheme']]
}>()

const settings = ref<AppSettings>({
  libraryRoot: '',
  trackerCsvPath: '',
  outputDirectory: '',
  scanOldFolder: false,
  scanOldCompletedFolder: false,
  omitHttp404Chapters: false,
  maxSimultaneousDownloads: DEFAULT_MAX_SIMULTANEOUS_DOWNLOADS,
  maxDownloadRetryAttempts: DEFAULT_DOWNLOAD_RETRY_ATTEMPTS,
  httpConnectTimeoutMs: DEFAULT_HTTP_CONNECT_TIMEOUT_MS,
  httpResponseReadTimeoutMs: DEFAULT_HTTP_RESPONSE_READ_TIMEOUT_MS,
  maxSimultaneousDiscoveries: DEFAULT_MAX_SIMULTANEOUS_DISCOVERIES,
  maxSimultaneousChaptersPerNovel: DEFAULT_MAX_SIMULTANEOUS_CHAPTERS_PER_NOVEL,
  domainRequestDelays: [],
  discoveryFreshnessHours: DEFAULT_DISCOVERY_FRESHNESS_HOURS,
  siteExtractionPreferences: [],
  epubCss: DEFAULT_EPUB_CSS,
  epubOutputPreferences: { ...DEFAULT_EPUB_OUTPUT_PREFERENCES },
  appTheme: 'light'
})
const error = ref('')
const success = ref('')
// The forms are shown only once the saved settings have been read, so a Save can never
// write the blank defaults over settings that failed to load.
const loaded = ref(false)
const loading = ref(false)

async function load(): Promise<void> {
  loading.value = true
  try {
    settings.value = await window.novelTracker.getSettings()
    loaded.value = true
    error.value = ''
  } catch (reason) {
    error.value = toMessage(reason)
  } finally {
    loading.value = false
  }
}

onMounted(load)

// Every section reports a saved result or a failure through these two handlers.
function handleSaved(saved: AppSettings, message: string): void {
  const themeChanged = saved.appTheme !== settings.value.appTheme
  settings.value = saved
  error.value = ''
  success.value = message
  if (themeChanged) emit('themeChanged', saved.appTheme)
}

function handleFailed(message: string): void {
  success.value = ''
  error.value = message
}

function handleDone(message: string): void {
  error.value = ''
  success.value = message
}
</script>

<template>
  <section class="library-page configuration-page">
    <section class="intro">
      <p class="eyebrow">APP PREFERENCES</p>
      <h2>Configuration</h2>
      <p>Set local folders, queue behavior, appearance, and EPUB defaults.</p>
    </section>

    <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
    <Message v-if="success" :key="success" severity="success" closable class="feedback" @close="success = ''">{{ success }}</Message>

    <p v-if="!loaded && loading" class="help-text" role="status">Loading your settings…</p>
    <div v-else-if="!loaded" class="help-text">
      <p>Your settings could not be loaded, so nothing is shown that could replace them.</p>
      <Button label="Try again" icon="pi pi-refresh" size="small" severity="secondary" outlined @click="load" />
    </div>

    <template v-if="loaded">
      <ConfigurationPaths :settings="settings" @saved="handleSaved" @failed="handleFailed" />
      <ConfigurationQueueSettings :settings="settings" @saved="handleSaved" @failed="handleFailed" />
      <ConfigurationSiteRules :settings="settings" @saved="handleSaved" @failed="handleFailed" />
      <ConfigurationLibraryScan :settings="settings" @saved="handleSaved" @failed="handleFailed" />
      <ConfigurationEpubDefaults :settings="settings" @saved="handleSaved" @failed="handleFailed" />
    </template>
    <ConfigurationDiagnostics @done="handleDone" @failed="handleFailed" />
  </section>
</template>
