/**
 * Readers for the JSON files that older versions of the app used for the library
 * index and the download queue.
 *
 * They exist for one reason: the one-time import into SQLite (see the SQLite
 * repositories). Nothing else should read these files. They are kept apart from
 * `localStore.ts` so the current storage code does not carry them, and so they
 * can be deleted together once the import is no longer needed.
 */
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  DiscoveryQueueItem,
  LibraryIndex,
  QueueChapter
} from '../../shared/contracts'
import { isNodeError } from '../../shared/errors'
import {
  isRecord,
  readJson,
  readJsonWithQuarantine,
  writeJson
} from '../services/localStore'

let libraryIndexCache:
  | {
      path: string
      size: number
      modifiedAtMs: number
      changedAtMs: number
      index: LibraryIndex | null
    }
  | undefined

export function clearLibraryIndexCache(): void {
  libraryIndexCache = undefined
}

export function isDiscoveryQueueArray(
  value: unknown
): value is DiscoveryQueueItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        (item.recoveryReason === undefined ||
          item.recoveryReason === 'missing-history') &&
        (item.chapterSummary === undefined || isRecord(item.chapterSummary)) &&
        (item.chapters === undefined ||
          (Array.isArray(item.chapters) && item.chapters.every(isRecord)))
    )
  )
}

function supportedEbookIndex(index: LibraryIndex | null): LibraryIndex | null {
  if (!index || !Array.isArray(index.files)) return index
  const files = index.files
    .filter((file) => file.format === 'EPUB' || file.format === 'AZW3')
    .map((file) => ({
      id: file.id,
      path: file.path,
      relativePath: file.relativePath,
      filename: file.filename,
      format: file.format,
      folderState: file.folderState,
      size: file.size,
      modifiedAt: file.modifiedAt,
      novelTitle: file.novelTitle,
      ...(file.stableBookId ? { stableBookId: file.stableBookId } : {}),
      ...(file.volumeIndex ? { volumeIndex: file.volumeIndex } : {}),
      author: file.author,
      language: file.language,
      chapterTitles: file.chapterTitles,
      chapterTitleKeys: file.chapterTitleKeys,
      chapterNumbers: file.chapterNumbers,
      filenameRange: file.filenameRange,
      coverageConfidence: file.coverageConfidence,
      coverPath: file.coverPath,
      inspectionError: file.inspectionError
    }))
  return { ...index, files }
}

export async function readLibraryIndex(
  dataDirectory: string
): Promise<LibraryIndex | null> {
  const path = join(dataDirectory, 'library-index.json')
  let details
  try {
    details = await stat(path)
  } catch (error) {
    if (!(isNodeError(error) && error.code === 'ENOENT')) throw error
    if (libraryIndexCache?.path === path) libraryIndexCache = undefined
    return null
  }
  if (
    libraryIndexCache?.path === path &&
    libraryIndexCache.size === details.size &&
    libraryIndexCache.modifiedAtMs === details.mtimeMs &&
    libraryIndexCache.changedAtMs === details.ctimeMs
  ) {
    return libraryIndexCache.index
  }

  const index = supportedEbookIndex(
    await readJson<LibraryIndex | null>(path, null)
  )
  libraryIndexCache = {
    path,
    size: details.size,
    modifiedAtMs: details.mtimeMs,
    changedAtMs: details.ctimeMs,
    index
  }
  return index
}

export async function readLibraryIndexBackup(
  dataDirectory: string
): Promise<LibraryIndex | null> {
  return supportedEbookIndex(
    await readJson<LibraryIndex | null>(
      join(dataDirectory, 'library-index.backup.json'),
      null
    )
  )
}

export async function readLibraryIndexBackupDate(
  dataDirectory: string
): Promise<string | null> {
  try {
    const details = await stat(join(dataDirectory, 'library-index.backup.json'))
    return details.isFile() ? details.mtime.toISOString() : null
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') return null
    throw error
  }
}

export async function readDiscoveryQueue(
  dataDirectory: string
): Promise<DiscoveryQueueItem[]> {
  return readJsonWithQuarantine(
    join(dataDirectory, 'discovery-queue.json'),
    [],
    isDiscoveryQueueArray
  )
}

export function discoveryQueueChaptersPath(
  dataDirectory: string,
  queueItemId: string
): string {
  if (!/^[\da-f-]{36}$/i.test(queueItemId))
    throw new Error('Invalid download queue identifier.')
  return join(
    dataDirectory,
    'download-artifacts',
    queueItemId,
    'queue-chapters.json'
  )
}

export function discoveryQueueSelectionPath(
  dataDirectory: string,
  queueItemId: string
): string {
  if (!/^[\da-f-]{36}$/i.test(queueItemId))
    throw new Error('Invalid download queue identifier.')
  return join(
    dataDirectory,
    'download-artifacts',
    queueItemId,
    'queue-selection.json'
  )
}

export async function readDiscoveryQueueItemChapters(
  dataDirectory: string,
  queueItemId: string
): Promise<QueueChapter[] | null> {
  const chaptersPath = discoveryQueueChaptersPath(dataDirectory, queueItemId)
  const selectionPath = discoveryQueueSelectionPath(dataDirectory, queueItemId)
  const chapters = await readJson<QueueChapter[] | null>(chaptersPath, null)
  if (chapters !== null && !Array.isArray(chapters)) {
    throw new Error('The saved queue chapter list is invalid.')
  }
  if (!chapters) return null

  const savedSelection = await readJson<string[] | null>(selectionPath, null)
  if (
    savedSelection !== null &&
    (!Array.isArray(savedSelection) ||
      savedSelection.some((id) => typeof id !== 'string'))
  ) {
    throw new Error('The saved queue chapter selection is invalid.')
  }
  const selectedIds =
    savedSelection ??
    chapters.filter((chapter) => chapter.selected).map((chapter) => chapter.id)
  if (savedSelection === null) {
    await writeJson(selectionPath, selectedIds)
    await writeJson(
      chaptersPath,
      chapters.map(({ selected: _selected, ...chapter }) => chapter)
    )
  }
  const selectedIdSet = new Set(selectedIds)
  return chapters.map((chapter) => ({
    ...chapter,
    selected: selectedIdSet.has(chapter.id)
  }))
}
