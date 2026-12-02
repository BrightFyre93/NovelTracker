import type { TrackerNovel } from '../../../shared/contracts'

/** One row ticked in the multi-select tracker picker, with the source URL chosen for it. */
export interface TrackerPickerSelection {
  novel: TrackerNovel
  sourceUrl: string
}
