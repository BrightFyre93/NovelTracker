import { app, dialog } from 'electron'
import { readFile, readdir, statfs, writeFile } from 'node:fs/promises'
import { arch, homedir, release, totalmem, userInfo } from 'node:os'
import { join } from 'node:path'
import type { IpcContext } from './context'
import { z } from 'zod'
import { isNodeError } from '../../shared/errors'
import { buildDiagnosticsReport } from '../services/diagnosticsReport'
import { flushLocalLogger } from '../services/localLogger'

type SettingsIpcContext = Pick<
  IpcContext,
  | 'handle'
  | 'settingsService'
  | 'settingsUpdatePatchSchema'
  | 'dataDirectory'
  | 'discoveryQueue'
  | 'libraryIndexRepository'
  | 'mainWindow'
>

const LOG_LINES_IN_REPORT = 400
const PROBLEM_STATUSES = new Set(['failed', 'packaging-failed', 'partially-completed'])
const MAX_PROBLEM_JOBS = 20

async function readLines(path: string): Promise<string[]> {
  try {
    return (await readFile(path, 'utf8')).split(/\r?\n/).filter(Boolean)
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') return []
    throw error
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function fileStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
}

export function registerSettingsIpcHandlers(context: SettingsIpcContext): void {
  const { handle, settingsService, settingsUpdatePatchSchema } = context

  handle('typed', 'settings:get', z.tuple([]), async () =>
    settingsService.get()
  )

  handle(
    'result',
    'settings:update',
    z.tuple([settingsUpdatePatchSchema]),
    (_event, patch) => settingsService.update(patch)
  )

  // A redacted report the user can read and share when something goes wrong. It is
  // written only where the user chooses, and nothing is uploaded.
  handle('validated-result', 'diagnostics:export', z.tuple([]), async () => {
    const generatedAt = new Date()
    const options = {
      title: 'Save diagnostics report',
      defaultPath: join(app.getPath('documents'), `NovelTracker-diagnostics-${fileStamp(generatedAt)}.txt`),
      filters: [{ name: 'Text file', extensions: ['txt'] }]
    }
    const window = context.mainWindow
    const picked = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
    if (picked.canceled || !picked.filePath) return { ok: true, value: { path: null } }

    await flushLocalLogger()
    const dataDirectory = context.dataDirectory()
    const logPath = join(dataDirectory, 'logs', 'novel-tracker.log')
    let logLines = await readLines(logPath)
    if (logLines.length < LOG_LINES_IN_REPORT) {
      logLines = [...(await readLines(`${logPath}.1`)), ...logLines]
    }

    const queueStatusCounts: Record<string, number> = {}
    for (const item of context.discoveryQueue) {
      queueStatusCounts[item.status] = (queueStatusCounts[item.status] ?? 0) + 1
    }
    const problemJobs = context.discoveryQueue
      .filter((item) => PROBLEM_STATUSES.has(item.status))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, MAX_PROBLEM_JOBS)
      .map((item) => ({
        status: item.status,
        host: hostOf(item.sourceUrl),
        error: item.error.slice(0, 300)
      }))

    const overview = await context.libraryIndexRepository.readOverview().catch(() => null)
    const freeSpaceBytes = await statfs(dataDirectory)
      .then((stats) => stats.bavail * stats.bsize)
      .catch(() => null)
    const jobLogCount = await readdir(join(dataDirectory, 'logs', 'jobs'))
      .then((names) => names.length)
      .catch(() => 0)

    const report = buildDiagnosticsReport({
      generatedAt,
      app: {
        name: app.getName(),
        version: app.getVersion(),
        packaged: app.isPackaged,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        arch: arch(),
        osRelease: release(),
        totalMemoryMb: Math.round(totalmem() / 1024 ** 2)
      },
      dataDirectory,
      homeDirectory: homedir(),
      userName: userInfo().username,
      settings: { ...settingsService.current },
      queueStatusCounts,
      problemJobs,
      library: overview
        ? {
            fileCount: overview.fileCount,
            scannedAt: overview.scannedAt,
            scanErrors: overview.scanErrors
          }
        : null,
      freeSpaceBytes,
      jobLogCount,
      logLines: logLines.slice(-LOG_LINES_IN_REPORT)
    })
    await writeFile(picked.filePath, report, 'utf8')
    return { ok: true, value: { path: picked.filePath } }
  })
}
