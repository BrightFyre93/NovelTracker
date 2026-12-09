import { resolve } from 'node:path'

/**
 * Whether two paths name the same place. Windows and macOS file systems ignore
 * case by default, so only there are paths compared without regard to case.
 * This is the one place that decision is made.
 */
const IGNORES_CASE = process.platform === 'win32' || process.platform === 'darwin'

export function samePath(left: string, right: string): boolean {
  const a = resolve(left)
  const b = resolve(right)
  return IGNORES_CASE ? a.toLowerCase() === b.toLowerCase() : a === b
}
