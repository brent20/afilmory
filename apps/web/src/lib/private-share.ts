/**
 * Tracks whether this page was opened from a private share link (/?s=<secret>).
 * Kept dependency-free so main.tsx can import it before the app loads.
 */
const KEY = '__PRIVATE_SHARE__'
const SLUG_KEY = '__PRIVATE_SHARE_SLUG__'

type ShareWindow = Window & { [KEY]?: boolean, [SLUG_KEY]?: string }

export const markPrivateShare = (slug?: string): void => {
  ;(window as ShareWindow)[KEY] = true
  ;(window as ShareWindow)[SLUG_KEY] = slug
}

export const isPrivateShare = (): boolean => typeof window !== 'undefined' && (window as ShareWindow)[KEY] === true

/** The share keyword exactly as it was typed in the link (e.g. "SHAREDGallery"), if known. */
export const getPrivateShareSlug = (): string | undefined =>
  typeof window === 'undefined' ? undefined : (window as ShareWindow)[SLUG_KEY]
