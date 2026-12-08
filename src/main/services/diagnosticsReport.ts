import { redactLogString } from './localLogger'

/** What the diagnostics report is built from. Everything here is plain data. */
export interface DiagnosticsInput {
  generatedAt: Date
  app: {
    name: string
    version: string
    packaged: boolean
    electron: string
    chrome: string
    node: string
    platform: string
    arch: string
    osRelease: string
    totalMemoryMb: number
  }
  dataDirectory: string
  /** The user's home folder and account name, replaced wherever they appear. */
  homeDirectory: string
  userName: string
  settings: Record<string, unknown>
  /** Job counts per status. */
  queueStatusCounts: Record<string, number>
  /** Recent jobs that did not finish: host only, never the title or the full URL. */
  problemJobs: Array<{ status: string; host: string; error: string }>
  library: { fileCount: number; scannedAt: string; scanErrors: number } | null
  freeSpaceBytes: number | null
  jobLogCount: number
  /** The newest log lines, oldest first. */
  logLines: string[]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** A folder as it may be written with either slash style. */
function pathPattern(path: string): RegExp {
  const parts = path.split(/[\\/]+/).filter(Boolean).map(escapeRegExp)
  return new RegExp(parts.join('[\\\\/]+'), 'gi')
}

/**
 * Removes what should not leave the computer in a shared report: secrets (as in
 * the log), the user's account name inside paths, and the query string, fragment
 * and login part of every URL. Paths keep their drive and folder structure so
 * problems with a folder can still be understood.
 */
export function redactDiagnosticsText(
  text: string,
  homeDirectory: string,
  userName: string
): string {
  let result = redactLogString(text)
  if (homeDirectory.trim()) result = result.replace(pathPattern(homeDirectory), '%USERPROFILE%')
  if (userName.trim().length >= 3) {
    // A remaining copy of the account name inside another path (for example D:\Users\name\...).
    result = result.replace(
      new RegExp(`([\\\\/]Users[\\\\/])${escapeRegExp(userName)}(?=[\\\\/"'\\s]|$)`, 'gi'),
      '$1<user>'
    )
  }
  return result.replace(
    /(https?:\/\/)(?:[^\s/@"']+@)?([^\s?#"'<>)\]]+)(?:[?#][^\s"'<>)\]]*)?/gi,
    '$1$2'
  )
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`
  return `${bytes.toLocaleString('en-US')} bytes`
}

export function buildDiagnosticsReport(input: DiagnosticsInput): string {
  const { app } = input
  const lines: string[] = []
  const add = (text = ''): void => {
    lines.push(text)
  }

  add(`${app.name} diagnostics report`)
  add(`Created: ${input.generatedAt.toISOString()}`)
  add(
    'This report has been redacted: passwords, tokens and cookies, your account name in paths, and URL query strings are removed. The queue summary names no novels, and chapter text is never included, but the log lines can still mention site addresses, folder names and file names. Read it before sharing it.'
  )
  add()
  add('== Application ==')
  add(`Version: ${app.version}${app.packaged ? '' : ' (development build)'}`)
  add(`Electron ${app.electron} · Chromium ${app.chrome} · Node ${app.node}`)
  add(`System: ${app.platform} ${app.arch}, release ${app.osRelease}, ${app.totalMemoryMb.toLocaleString('en-US')} MB memory`)
  add(`Data folder: ${input.dataDirectory}`)
  add(
    `Free space on the data drive: ${input.freeSpaceBytes === null ? 'unknown' : formatBytes(input.freeSpaceBytes)}`
  )
  add()
  add('== Settings ==')
  for (const [key, value] of Object.entries(input.settings)) {
    add(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
  }
  add()
  add('== Queue ==')
  const statuses = Object.entries(input.queueStatusCounts)
  add(statuses.length === 0 ? 'No jobs.' : statuses.map(([status, count]) => `${status}: ${count}`).join(' · '))
  for (const job of input.problemJobs) {
    add(`- ${job.status} · ${job.host || 'unknown host'} · ${job.error || 'no error text'}`)
  }
  add()
  add('== Library ==')
  add(
    input.library
      ? `${input.library.fileCount.toLocaleString('en-US')} indexed files, last scan ${input.library.scannedAt}, ${input.library.scanErrors.toLocaleString('en-US')} files with issues`
      : 'No library index.'
  )
  add(`Per-job failure logs kept: ${input.jobLogCount}`)
  add()
  add(`== Recent log (${input.logLines.length} lines) ==`)
  for (const line of input.logLines) add(line)

  return redactDiagnosticsText(lines.join('\n'), input.homeDirectory, input.userName) + '\n'
}
