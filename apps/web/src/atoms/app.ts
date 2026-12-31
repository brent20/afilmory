import { atom } from 'jotai'

import { isPrivateShare } from '~/lib/private-share'

export type GallerySortBy = 'date'
export type GallerySortOrder = 'asc' | 'desc'
export type GalleryViewMode = 'sheet' | 'canvas'

/**
 * Default sort direction.
 * - Main gallery: newest first.
 * - Private share galleries (/?s=<secret>): oldest first, so a shoot reads in the order it happened.
 *
 * markPrivateShare() runs in main.tsx before this module is loaded (bootstrap is a dynamic import),
 * so isPrivateShare() is already accurate here.
 */
export const DEFAULT_SORT_ORDER: GallerySortOrder = isPrivateShare() ? 'asc' : 'desc'

export interface DateRangeFilter {
  from: string | null
  to: string | null
}

export const gallerySettingAtom = atom({
  sortBy: 'date' as GallerySortBy,
  sortOrder: DEFAULT_SORT_ORDER as GallerySortOrder,
  selectedTags: [] as string[],
  selectedCameras: [] as string[], // Selected camera display names
  selectedLenses: [] as string[], // Selected lens display names
  selectedRatings: null as number | null, // Selected minimum rating threshold
  selectedDateRange: null as DateRangeFilter | null,
  tagFilterMode: 'union' as 'union' | 'intersection', // Tag filtering logic mode

  viewMode: 'sheet' as GalleryViewMode,
})

export const isExiftoolLoadedAtom = atom(false)

// Command Palette state
export const isCommandPaletteOpenAtom = atom(false)
