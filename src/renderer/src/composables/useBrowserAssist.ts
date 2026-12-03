import { ref, watch, type Ref } from 'vue'
import { toMessage } from '../../../shared/errors'
import { useDownloadStore } from '../stores/download'

/**
 * Browser-assisted discovery on the Prepare page: opening the visible Chromium
 * window for sign-in or verification, discovering with its session, and
 * clearing the saved browser data. The assist state is dropped when the URL in
 * the field no longer matches the page the browser was opened for.
 */
export function useBrowserAssist(chapterSearch: Ref<string>) {
  const store = useDownloadStore()

  const browserBusy = ref(false)
  const browserAssistOpen = ref(false)
  const browserDiscoveryRunning = ref(false)
  const browserPageTitle = ref('')
  const browserAssistUrl = ref('')
  const confirmClearBrowser = ref(false)

  function resetBrowserAssist(): void {
    browserAssistOpen.value = false
    browserPageTitle.value = ''
    browserAssistUrl.value = ''
  }

  watch(
    () => store.url,
    (value) => {
      if (browserAssistUrl.value && value.trim() !== browserAssistUrl.value) resetBrowserAssist()
    }
  )

  async function openBrowserForVerification(): Promise<void> {
    store.error = ''
    browserBusy.value = true
    try {
      const result = await window.novelTracker.openVerificationBrowser(store.url)
      if (!result.ok) {
        browserAssistOpen.value = false
        browserAssistUrl.value = ''
        store.error = result.error
        return
      }
      browserAssistOpen.value = true
      browserPageTitle.value = result.value.title
      browserAssistUrl.value = store.url.trim()
    } catch (reason) {
      store.error = toMessage(reason)
    } finally {
      browserBusy.value = false
    }
  }

  async function discoverWithBrowser(): Promise<void> {
    store.error = ''
    store.success = ''
    store.busy = true
    browserBusy.value = true
    try {
      if (!browserAssistOpen.value || browserAssistUrl.value !== store.url.trim()) {
        const session = await window.novelTracker.openVerificationBrowser(store.url)
        if (!session.ok) {
          browserAssistOpen.value = false
          browserAssistUrl.value = ''
          store.error = session.error
          return
        }
        browserAssistOpen.value = true
        browserAssistUrl.value = store.url.trim()
        browserPageTitle.value = session.value.title
        store.success =
          'Visible Chromium is open. Complete any sign-in or verification manually, then click Discover using browser again.'
        return
      }

      browserDiscoveryRunning.value = true
      const result = await window.novelTracker.discoverWithBrowser(store.url)
      if (!result.ok) {
        store.error = result.error
        if (result.error.includes('Open the visible browser')) {
          browserAssistOpen.value = false
          browserAssistUrl.value = ''
        }
        return
      }
      chapterSearch.value = ''
      store.applyDiscovery({
        ...result.value,
        parserName: `${result.value.parserName} (browser-assisted)`
      })
      store.success =
        'Browser-assisted discovery completed. Browser cookies are used only for browser-assisted requests.'
    } catch (reason) {
      store.error = toMessage(reason)
    } finally {
      store.busy = false
      browserBusy.value = false
      browserDiscoveryRunning.value = false
    }
  }

  async function cancelBrowserDiscovery(): Promise<void> {
    try {
      await window.novelTracker.cancelBrowserDiscovery()
    } catch (reason) {
      store.error = toMessage(reason)
    }
  }

  async function clearBrowserData(): Promise<void> {
    confirmClearBrowser.value = false
    store.error = ''
    store.success = ''
    browserBusy.value = true
    try {
      const result = await window.novelTracker.clearBrowserSession()
      if (!result.ok) {
        store.error = result.error
        return
      }
      resetBrowserAssist()
      store.success = 'Saved browser session data was cleared.'
    } catch (reason) {
      store.error = toMessage(reason)
    } finally {
      browserBusy.value = false
    }
  }

  return {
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
  }
}
