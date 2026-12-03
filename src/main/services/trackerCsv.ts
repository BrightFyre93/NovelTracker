import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { parse } from 'csv-parse/sync'
import type { TrackerNovel, TrackerSource } from '../../shared/contracts'

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
  } catch {
    return false
  }
}

/**
 * The Android CSV has no URL columns: it stores the site page name in `Slug` and
 * the sources a novel exists on in `Found On` (`com`, `net`, ...). A source's
 * novel page is built from its key and the slug, using the same page shapes as
 * the Android app and the discovery parsers.
 */
interface SlugSource {
  label: string
  build: (slug: string) => string
}

const SLUG_SOURCES = new Map<string, SlugSource>([
  ['com', { label: 'novelfull.com', build: (slug) => `https://novelfull.com/${slug}.html` }],
  ['net', { label: 'novelfull.net', build: (slug) => `https://novelfull.net/${slug}.html` }],
  ['novelbin', { label: 'novelbin.cc', build: (slug) => `https://novelbin.cc/book/${slug}/` }],
  [
    'freewebnovel',
    { label: 'freewebnovel.com', build: (slug) => `https://freewebnovel.com/novel/${slug}` }
  ]
])

/** The source keys listed in `Found On` / `Preferred Source`, preferred first, known keys only. */
function sourceKeys(row: Record<string, string>): string[] {
  const listed = (row['Found On'] ?? '')
    .split(/[,;]/)
    .map((key) => key.trim().toLowerCase())
    .filter((key) => SLUG_SOURCES.has(key))
  const keys = listed.length > 0 ? [...new Set(listed)] : ['com', 'net']
  const preferred = (row['Preferred Source'] ?? '').trim().toLowerCase()
  return keys.includes(preferred) ? [preferred, ...keys.filter((key) => key !== preferred)] : keys
}

function slugSources(row: Record<string, string>): TrackerSource[] {
  const slug = (row.Slug ?? '').trim()
  if (!slug) return []
  // The slug column may hold a full link instead of a page name.
  if (isHttpUrl(slug)) return [{ label: 'Slug link', url: slug, valid: true }]
  const pageName = encodeURIComponent(slug)
  return sourceKeys(row).flatMap((key) => {
    const source = SLUG_SOURCES.get(key)
    if (!source) return []
    const url = source.build(pageName)
    return [{ label: source.label, url, valid: isHttpUrl(url) }]
  })
}

export async function readTrackerCsv(path: string): Promise<TrackerNovel[]> {
  const source = await readFile(path, 'utf8')
  const rows = parse<Record<string, string>>(source, {
    bom: true,
    columns: true,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true
  })

  return rows.map((row, index) => {
    const title = row['Name of Series']?.trim() ?? ''
    const stableId = row['Stable ID']?.trim()
    if (!title) throw new Error(`CSV row ${index + 2} has no "Name of Series" value.`)

    const explicitSources: TrackerSource[] = [
      ['URL (com)', row['URL (com)']],
      ['URL (net)', row['URL (net)']]
    ]
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0)
      .map(([label, url]) => ({ label, url: url.trim(), valid: isHttpUrl(url.trim()) }))
    // Slug-built sources fill in what the URL columns do not already cover.
    const knownUrls = new Set(explicitSources.map((source) => source.url))
    const sources: TrackerSource[] = [
      ...explicitSources,
      ...slugSources(row).filter((source) => !knownUrls.has(source.url))
    ]

    const identity = stableId || createHash('sha256')
      .update(`${title}\n${row.Slug ?? ''}\n${row['Author'] ?? ''}`)
      .digest('hex')

    return {
      stableId: identity,
      rowNumber: index + 2,
      title,
      siteTitle: row['Site Title']?.trim() ?? '',
      author: row.Author?.trim() ?? '',
      alternativeNames: row['Alternative Names']?.trim() ?? '',
      sources
    }
  })
}
