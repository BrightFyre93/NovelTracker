import { ref, type Ref } from 'vue'
import type { LibraryIndexOverview } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useLibraryStore } from '../stores/library'

type PossibleMove = NonNullable<LibraryIndexOverview['possibleMoves']>[number]

/** The error and success messages the Library page shows. */
export interface LibraryFeedback {
  error: Ref<string>
  success: Ref<string>
}

export interface LibraryScanDeps {
  feedback: LibraryFeedback
  index: Ref<LibraryIndexOverview | null>
  libraryRoot: Ref<string>
  clearSelectedNovel: () => void
  refreshNovelSummaries: () => Promise<unknown>
  selectFirstNovel: () => void
}

/**
 * Scanning or rebuilding the library index (including asking which older file a
 * moved file's correction belongs to), and restoring the index backup.
 */
export function useLibraryScan(deps: LibraryScanDeps) {
  const { error, success } = deps.feedback
  const libraryState = useLibraryStore()

  const backupDate = ref<string | null>(null)
  const restoringBackup = ref(false)
  const confirmRestore = ref(false)
  const pendingMove = ref<PossibleMove | null>(null)
  let resolvePendingMove: ((choice: number | null) => void) | null = null

  /** Asks which older file's correction belongs to a moved file (null: none). */
  function askLegacyMove(move: PossibleMove): Promise<number | null> {
    pendingMove.value = move
    return new Promise((resolve) => {
      resolvePendingMove = resolve
    })
  }

  function decideLegacyMove(choice: number | null): void {
    const resolve = resolvePendingMove
    resolvePendingMove = null
    pendingMove.value = null
    resolve?.(choice)
  }

  async function scan(forceRebuild = false): Promise<void> {
    error.value = ''
    success.value = ''
    libraryState.progress = null
    libraryState.cancelError = ''
    libraryState.cancelling = false
    libraryState.scanning = true
    let overview: LibraryIndexOverview | null = null
    try {
      const result = await window.novelTracker.scanLibrary(forceRebuild)
      if (!result.ok) {
        error.value = result.error
        return
      }
      overview = result.value
      deps.index.value = overview
      backupDate.value = await window.novelTracker.getLibraryIndexBackupDate()
    } catch (reason) {
      error.value = toMessage(reason)
      return
    } finally {
      libraryState.scanning = false
      libraryState.cancelling = false
      libraryState.progress = null
      libraryState.cancelError = ''
    }
    if (!overview) return

    try {
      // The scan dialog is closed now, so the app can answer questions again.
      let transferredCorrections = 0
      let unresolvedMoves = 0
      for (const move of overview.possibleMoves ?? []) {
        const choice = await askLegacyMove(move)
        const candidate = choice === null ? undefined : move.candidates[choice]
        if (!candidate) {
          unresolvedMoves += 1
          continue
        }
        const correctionResult = await window.novelTracker.correctLibraryFile(
          move.newFileId,
          candidate.correction
        )
        if (!correctionResult.ok) {
          error.value = correctionResult.error
          unresolvedMoves += 1
          continue
        }
        transferredCorrections += 1
        deps.index.value = correctionResult.value.index
      }
      deps.clearSelectedNovel()
      await deps.refreshNovelSummaries()
      deps.selectFirstNovel()
      const cacheSummary = overview.scanSummary
      const cacheMessage = cacheSummary
        ? ` Reused metadata for ${cacheSummary.reusedFiles.toLocaleString()} files; inspected ${cacheSummary.inspectedFiles.toLocaleString()}.`
        : ''
      const errorMessage = overview.scanErrors
        ? ` ${overview.scanErrors.toLocaleString()} files need attention.`
        : ''
      const moveMessage = [
        transferredCorrections
          ? ` Transferred ${transferredCorrections} confirmed legacy correction${transferredCorrections === 1 ? '' : 's'}.`
          : '',
        unresolvedMoves
          ? ` ${unresolvedMoves} possible legacy move${unresolvedMoves === 1 ? '' : 's'} left unchanged.`
          : ''
      ].join('')
      success.value = `${forceRebuild ? 'Rebuilt' : 'Indexed'} ${overview.fileCount.toLocaleString()} files.${cacheMessage}${errorMessage}${moveMessage}`
    } catch (reason) {
      error.value = toMessage(reason)
    }
  }

  function askRestoreBackup(): void {
    if (backupDate.value && !restoringBackup.value) confirmRestore.value = true
  }

  async function restoreBackup(): Promise<void> {
    confirmRestore.value = false
    if (!backupDate.value || restoringBackup.value) return
    error.value = ''
    success.value = ''
    restoringBackup.value = true
    try {
      const result = await window.novelTracker.restoreLibraryIndexBackup()
      if (!result.ok) {
        error.value = result.error
        return
      }
      deps.index.value = result.value
      deps.libraryRoot.value = result.value.libraryRoot
      deps.clearSelectedNovel()
      await deps.refreshNovelSummaries()
      deps.selectFirstNovel()
      backupDate.value = await window.novelTracker.getLibraryIndexBackupDate()
      success.value = 'Library index backup restored.'
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      restoringBackup.value = false
    }
  }

  return {
    backupDate,
    restoringBackup,
    confirmRestore,
    pendingMove,
    decideLegacyMove,
    scan,
    askRestoreBackup,
    restoreBackup
  }
}
