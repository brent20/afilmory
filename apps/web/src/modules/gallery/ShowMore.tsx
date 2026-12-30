import { clsxm, focusRing } from '@afilmory/utils'

import { usePhotos, usePhotoViewer } from '~/hooks/usePhotoViewer'
import { trackEvent } from '~/lib/analytics'
import { GALLERY_BATCH_SIZE, GALLERY_GUTTER } from '~/lib/gallery-layout'
import { formatPeriod } from '~/lib/period-label'
import type { PhotoManifest } from '~/types/photo'

/** How many of the next photos can peek out above the buttons (only the first row is visible). */
const PREVIEW_COUNT = 8

const buttonClassName = clsxm(
  focusRing,
  'text-text-secondary h-11 rounded-full border px-6 text-sm font-medium transition-colors duration-200 hover:text-white',
)

interface ShowMoreProps {
  /** Photos not yet in the grid, in gallery order. */
  hidden: PhotoManifest[]
  onShowMore: () => void
}

/** The end of the grid: a faded peek at the next photos, "More to explore" and "Surprise me". */
export const ShowMore = ({ hidden, onShowMore }: ShowMoreProps) => {
  const photos = usePhotos()
  const { openViewer } = usePhotoViewer()
  const period = formatPeriod(hidden.slice(0, GALLERY_BATCH_SIZE))

  // Opens a random photo that isn't in the grid yet. Swiping in the viewer carries on from there.
  const surprise = () => {
    const pick = hidden[Math.floor(Math.random() * hidden.length)]
    if (!pick) {
      return
    }
    trackEvent('surprise_me', { photo_id: pick.id })
    openViewer(photos.findIndex(photo => photo.id === pick.id))
  }

  return (
    <div style={{ marginTop: GALLERY_GUTTER.mobile }}>
      {/* A second, mouse-and-touch way to load more; keyboard users have the button below. */}
      <div
        aria-hidden="true"
        onClick={onShowMore}
        className="grid h-28 cursor-pointer grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 overflow-hidden mask-b-from-0% opacity-60 lg:h-32 lg:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] lg:gap-4"
      >
        {hidden.slice(0, PREVIEW_COUNT).map(photo => (
          <img
            key={photo.id}
            src={photo.thumbnailUrl}
            alt=""
            loading="lazy"
            draggable={false}
            className="h-40 w-full object-cover"
          />
        ))}
      </div>

      <div className="relative -mt-5 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onShowMore} className={clsxm(buttonClassName, 'border-white/20 hover:border-white/60')}>
          More to explore
        </button>
        <button type="button" onClick={surprise} className={clsxm(buttonClassName, 'border-accent/70 hover:border-accent')}>
          Surprise me
        </button>
      </div>

      {period && (
        <p className="text-text-secondary mt-3 text-center text-[13px]">
          {`Next up: ${period}`}
        </p>
      )}
    </div>
  )
}
