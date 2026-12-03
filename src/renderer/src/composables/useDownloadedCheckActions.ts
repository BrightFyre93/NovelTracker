import { ref, type Ref } from 'vue'
import type { DownloadedNovelLookupResult } from '../../../shared/contracts'
import { normalizeNovelSourceUrl } from '../../../shared/downloadedNovelLookup'
import { toMessage } from '../../../shared/errors'
import {
  LOOKUP_BATCH_SIZE,
  SEND_BATCH_SIZE,
  hostOf,
  plural,
  splitUrls,
  type ResultRow,
  type SavedMatch
} from './downloadedCheckModel'

export interface DownloadedCheckActionDeps {
  inputText: Ref<string>
  results: Ref<string[]>
  savedMatches: Ref<Record<string, SavedMatch>>
  busy: Ref<boolean>
  error: Ref<string>
  notice: Ref<string>
  rowLimits: Ref<Record<string, number>>
  persistSoon: () => void
  refreshJobs: () => Promise<void>
  rows: Readonly<{ value: ResultRow[] }>
  notFoundRows: Readonly<{ value: ResultRow[] }>
}

/** Everything the Downloaded Novel Check page does: check, recheck, copy, send to discovery, clear. */
export function useDownloadedCheckActions(deps: DownloadedCheckActionDeps) {
  const { inputText, results, savedMatches, busy, error, notice, rowLimits } = deps
  const confirmForget = ref(false)

  async function currentLibraryStamp(): Promise<string> {
    try {
      return (await window.novelTracker.getLibraryIndexSummary())?.scannedAt ?? ''
    } catch {
      return ''
    }
  }

  async function lookup(urls: string[]): Promise<DownloadedNovelLookupResult[]> {
    const found: DownloadedNovelLookupResult[] = []
    for (let offset = 0; offset < urls.length; offset += LOOKUP_BATCH_SIZE) {
      const response = await window.novelTracker.lookupDownloadedNovels(
        urls.slice(offset, offset + LOOKUP_BATCH_SIZE)
      )
      if (!response.ok) throw new Error(response.error)
      found.push(...response.value)
    }
    return found
  }

  /** Looks the URLs up and returns the updated saved matches (never mutates objects in place). */
  async function lookupAndSave(
    targets: Array<{ key: string; url: string }>,
    stamp: string
  ): Promise<{ saved: Record<string, SavedMatch>; missing: string[] }> {
    const fresh = await lookup(targets.map((target) => target.url))
    const byKey = new Map(fresh.map((result) => [normalizeNovelSourceUrl(result.url), result]))
    const saved = { ...savedMatches.value }
    const missing: string[] = []
    const checkedAt = new Date().toISOString()
    for (const { key, url } of targets) {
      const result = byKey.get(key)
      if (!result) {
        missing.push(url)
        continue
      }
      saved[key] = { ...result, key, url, checkedAt, libraryScannedAt: stamp }
    }
    return { saved, missing }
  }

  async function checkUrls(): Promise<void> {
    if (busy.value) return
    error.value = ''
    notice.value = ''
    const submitted = splitUrls(inputText.value)
    if (submitted.length === 0) return

    const shown = new Set(results.value)
    const unique = new Map<string, string>()
    const invalid: string[] = []
    let duplicates = 0
    for (const url of submitted) {
      const key = normalizeNovelSourceUrl(url)
      if (!key) {
        invalid.push(url)
        continue
      }
      if (shown.has(key) || unique.has(key)) {
        duplicates += 1
        continue
      }
      unique.set(key, url)
    }
    const invalidMessage = invalid.length
      ? `${plural(invalid.length, 'entry', 'entries')} skipped. Enter complete http:// or https:// novel URLs.`
      : ''
    if (unique.size === 0) {
      if (invalid.length) error.value = invalidMessage
      else notice.value = 'Those URLs are already in the results.'
      return
    }

    busy.value = true
    try {
      await deps.refreshJobs()
      const stamp = await currentLibraryStamp()
      const reusable: string[] = []
      const toLookUp: Array<{ key: string; url: string }> = []
      for (const [key, url] of unique) {
        const saved = savedMatches.value[key]
        if (saved && stamp !== '' && saved.libraryScannedAt === stamp) reusable.push(key)
        else toLookUp.push({ key, url })
      }
      let saved = savedMatches.value
      let missing: string[] = []
      if (toLookUp.length > 0) ({ saved, missing } = await lookupAndSave(toLookUp, stamp))
      savedMatches.value = saved
      const added = [...unique.keys()].filter((key) => key in saved)
      results.value = [...results.value, ...added]
      inputText.value = invalid.join('\n')
      const parts = [
        `Checked ${plural(added.length, 'URL')}`,
        reusable.length ? `${plural(reusable.length, 'saved match', 'saved matches')} reused` : '',
        toLookUp.length - missing.length > 0
          ? `${plural(toLookUp.length - missing.length, 'new lookup')} made`
          : ''
      ].filter(Boolean)
      notice.value = `${parts.join(' · ')}.${duplicates ? ` ${plural(duplicates, 'duplicate')} skipped.` : ''}`
      if (missing.length) error.value = `${plural(missing.length, 'URL')} could not be checked. Try again.`
      else if (invalid.length) error.value = invalidMessage
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      busy.value = false
      deps.persistSoon()
    }
  }

  async function recheckResults(): Promise<void> {
    const targets = deps.rows.value.map((row) => ({ key: row.key, url: row.entry.url }))
    if (targets.length === 0 || busy.value) return
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      await deps.refreshJobs()
      const { saved, missing } = await lookupAndSave(targets, await currentLibraryStamp())
      savedMatches.value = saved
      notice.value = `Rechecked ${plural(targets.length - missing.length, 'URL')} against the library and current jobs.`
      if (missing.length) error.value = `${plural(missing.length, 'URL')} could not be rechecked.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      busy.value = false
      deps.persistSoon()
    }
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  async function copyNotFound(): Promise<void> {
    error.value = ''
    notice.value = ''
    if (await copyText(deps.notFoundRows.value.map((row) => row.entry.url).join('\n'))) {
      notice.value = `Copied ${plural(deps.notFoundRows.value.length, 'not-found URL')}.`
    } else {
      error.value = 'The URLs could not be copied. Select them in the list and copy them manually.'
    }
  }

  async function copyOne(url: string): Promise<void> {
    error.value = ''
    notice.value = ''
    if (await copyText(url)) notice.value = 'Copied the URL.'
    else error.value = 'The URL could not be copied.'
  }

  async function sendNotFoundToDiscovery(): Promise<void> {
    // Only novels that are in neither the library nor a current job are sent.
    const candidates = [...deps.notFoundRows.value]
    if (candidates.length === 0 || busy.value) return
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      let added = 0
      for (let offset = 0; offset < candidates.length; offset += SEND_BATCH_SIZE) {
        const batch = candidates.slice(offset, offset + SEND_BATCH_SIZE)
        const response = await window.novelTracker.addDiscoveryQueueItems(
          batch.map((row) => ({
            title: row.entry.extractedName || hostOf(row.entry.url),
            author: '',
            sourceUrl: row.entry.url,
            origin: 'manual' as const
          }))
        )
        if (!response.ok) throw new Error(response.error)
        added += response.value.length
      }
      await deps.refreshJobs()
      const skipped = candidates.length - added
      notice.value = `Sent ${plural(added, 'novel')} to discovery. They now appear under current jobs.${
        skipped > 0 ? ` ${plural(skipped, 'novel')} could not be added because the queue already has that source.` : ''
      }`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      busy.value = false
    }
  }

  function removeResult(key: string): void {
    results.value = results.value.filter((candidate) => candidate !== key)
    deps.persistSoon()
  }

  function clearResults(): void {
    results.value = []
    rowLimits.value = {}
    error.value = ''
    notice.value = 'Results cleared. Saved matches were kept, so checking the same URLs again is instant until your library changes.'
    deps.persistSoon()
  }

  function forgetSavedMatches(): void {
    confirmForget.value = false
    results.value = []
    savedMatches.value = {}
    rowLimits.value = {}
    error.value = ''
    notice.value = 'All saved matches were removed.'
    deps.persistSoon()
  }

  return {
    confirmForget,
    checkUrls,
    recheckResults,
    copyNotFound,
    copyOne,
    sendNotFoundToDiscovery,
    removeResult,
    clearResults,
    forgetSavedMatches
  }
}
