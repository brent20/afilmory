import { photoLoader } from '@afilmory/data'
import { useAtomValue } from 'jotai'
import { use, useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'

import type { DateRangeFilter } from '~/atoms/app'
import { gallerySettingAtom } from '~/atoms/app'
import { setViewer, viewerAtom } from '~/atoms/viewer'
import { jotaiStore } from '~/lib/jotai'
import { trackView } from '~/lib/tracker'
import { sortPhotosByCaptureTime } from '~/modules/gallery/capture-time'
import type { GalleryFilters } from '~/modules/gallery/filters/facets'
import { photoMatches } from '~/modules/gallery/filters/facets'
import { PhotosContext } from '~/providers/photos-provider'
import type { PhotoManifest } from '~/types/photo'

const data = photoLoader.getPhotos()

// The last page the visitor was on that was not a photo ("/", "/work", "/metrics", ...).
// The photo viewer is its own route, so this is how closing it knows where to go back to
// when the photo link did not carry a `returnTo` state of its own.
let lastPagePath = '/'

/** Call once near the root of the app (App.tsx). */
export const useTrackLastPage = () => {
  const { pathname } = useLocation()

  useEffect(() => {
    if (!pathname.startsWith('/photos/')) {
      lastPagePath = pathname
    }
  }, [pathname])
}

// 抽取照片筛选和排序逻辑为独立函数
// Sort uses each photo's own wall-clock capture time (exif.DateTimeOriginal, offset ignored), the
// same date sections and captions show; photos without one go last. The date-range filter still
// compares the parsed instant (getPhotoDateMs) against viewer-local calendar days, so near midnight
// a photo can sit in a section whose day differs from the range that matched it.
const filterAndSortPhotos = (
  selectedTags: string[],
  selectedCameras: string[],
  selectedLenses: string[],
  selectedRatings: number | null,
  selectedDateRange: DateRangeFilter | null,
  sortOrder: 'asc' | 'desc',
  tagFilterMode: 'union' | 'intersection' = 'union',
) => {
  const filters: GalleryFilters = {
    tags: selectedTags,
    tagMode: tagFilterMode,
    cameras: selectedCameras,
    lenses: selectedLenses,
    minRating: selectedRatings,
    dateRange: selectedDateRange,
  }
  const filteredPhotos = data.filter(photo => photoMatches(photo, filters))

  return sortPhotosByCaptureTime(filteredPhotos, sortOrder)
}

// 提供一个 getter 函数供非 UI 组件使用
export const getFilteredPhotos = () => {
  // 直接从 jotaiStore 中读取当前状态
  const currentGallerySetting = jotaiStore.get(gallerySettingAtom)
  return filterAndSortPhotos(
    currentGallerySetting.selectedTags,
    currentGallerySetting.selectedCameras,
    currentGallerySetting.selectedLenses,
    currentGallerySetting.selectedRatings,
    currentGallerySetting.selectedDateRange,
    currentGallerySetting.sortOrder,
    currentGallerySetting.tagFilterMode,
  )
}

const useFilteredPhotos = (enabled: boolean) => {
  const {
    sortOrder,
    selectedTags,
    selectedCameras,
    selectedLenses,
    selectedRatings,
    selectedDateRange,
    tagFilterMode,
  } = useAtomValue(gallerySettingAtom)

  const filtered = useMemo(() => {
    if (!enabled) {
      return null
    }
    return filterAndSortPhotos(
      selectedTags,
      selectedCameras,
      selectedLenses,
      selectedRatings,
      selectedDateRange,
      sortOrder,
      tagFilterMode,
    )
  }, [
    enabled,
    sortOrder,
    selectedTags,
    selectedCameras,
    selectedLenses,
    selectedRatings,
    selectedDateRange,
    tagFilterMode,
  ])

  return filtered
}

export const usePhotos = () => useFilteredPhotos(true)!

export const useContextPhotos = () => {
  const photos = use(PhotosContext)
  if (!photos) {
    throw new Error('PhotosContext is not initialized')
  }
  return photos
}

export const usePhotoViewer = () => {
  // Read the list the provider already filtered and sorted; only filter here when there is no provider,
  // so the many gallery items calling this hook never re-filter the manifest each.
  const contextPhotos = use(PhotosContext) as PhotoManifest[] | null
  const fallbackPhotos = useFilteredPhotos(!contextPhotos)
  const photos = (contextPhotos ?? fallbackPhotos)!
  const navigate = useNavigate()
  const location = useLocation()
  const { photoId: urlPhotoId } = useParams()
  const viewerState = useAtomValue(viewerAtom)

  // Derive isOpen from URL params - viewer is open if a photoId param is present
  const isOpen = !!urlPhotoId

  // Derive currentIndex from URL photo ID
  const currentIndex = useMemo(() => {
    if (!urlPhotoId) {
      return viewerState.photoId ? photos.findIndex(p => p.id === viewerState.photoId) : 0
    }
    const index = photos.findIndex(p => p.id === urlPhotoId)
    return index !== -1 ? index : 0
  }, [urlPhotoId, photos, viewerState.photoId])

  const openViewer = useCallback(
    (index: number, element?: HTMLElement) => {
      const photo = photos[index]
      if (!photo) {
        return
      }

      setViewer(prev => ({
        ...prev,
        isOpen: true,
        openInstanceId: prev.openInstanceId + 1,
        pendingCloseInstanceId: null,
        photoId: photo.id,
        triggerElement: element || null,
      }))

      // Navigate to photo URL (creates history entry)
      navigate(`/photos/${photo.id}${location.search}`)

      // 防止背景滚动
      document.body.style.overflow = 'hidden'

      trackView(photo.id)
    },
    [photos, navigate, location.search],
  )

  const closeViewer = useCallback(() => {
    setViewer(prev => ({
      ...prev,
      isOpen: false,
      pendingCloseInstanceId: null,
      triggerElement: null,
    }))

    // If the photo was opened from another page (e.g. the /work or /metrics page), go back there.
    // A page can say so itself with `state={{ returnTo: '/work' }}` on its photo links; otherwise
    // fall back to the last page the visitor was on. The gallery and map are handled below.
    const stateReturnTo = (location.state as { returnTo?: string } | null)?.returnTo
    const lastPageReturnTo = lastPagePath !== '/' && lastPagePath !== '/map' ? lastPagePath : undefined
    const returnTo = typeof stateReturnTo === 'string' ? stateReturnTo : lastPageReturnTo
    if (typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
      navigate(returnTo, { state: { restore: true } })
    }
    else {
      // Navigate back to gallery (creates history entry)
      // Check if we're on the map path to preserve it
      const isMapPath = location.pathname.includes('/map')
      if (isMapPath) {
        navigate(`/map${location.search}`)
      }
      else {
        navigate(`/${location.search}`)
      }
    }

    // 恢复背景滚动
    document.body.style.overflow = ''
  }, [navigate, location.search, location.pathname, location.state])

  const goToIndex = useCallback(
    (index: number) => {
      if (index >= 0 && index < photos.length) {
        const photo = photos[index]

        // Skip if URL already points to this photo (prevents loop on browser back/forward)
        if (urlPhotoId === photo.id) {
          return
        }

        setViewer(prev => ({
          ...prev,
          photoId: photo.id,
        }))

        // Create history entry for each photo navigation to support browser back/forward.
        // Keep the router state so "close" still returns to the page the viewer was opened from.
        navigate(`/photos/${photo.id}${location.search}`, { state: location.state })

        trackView(photo.id)
      }
    },
    [photos, navigate, location.search, location.state, urlPhotoId],
  )

  return {
    isOpen,
    currentIndex,
    triggerElement: viewerState.triggerElement,
    openViewer,
    closeViewer,
    goToIndex,
  }
}
