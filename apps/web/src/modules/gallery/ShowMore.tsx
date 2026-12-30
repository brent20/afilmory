import { clsxm, focusRing } from '@afilmory/utils'

import { usePhotos, usePhotoViewer } from '~/hooks/usePhotoViewer'
import { trackEvent } from '~/lib/analytics'
import { GALLERY_BATCH_SIZE } from '~/lib/gallery-layout'
import { formatPeriod } from '~/lib/period-label'
import type { PhotoManifest } from '~/types/photo'

const buttonClassName = clsxm(
  focusRing,
  'text-text-secondary h-11 rounded-full border px-6 text-sm font-medium transition-colors duration-200 hover:text-white',
)

interface ShowMoreProps {
  /** Photos not yet in the grid, in gallery order. */
  hidden: PhotoManifest[]
  onShowMore: () => void
  /** Pull the buttons up over the faded previews at the end of the photo grid. */
  overlap: boolean
}

/** The end of the grid: "More to explore" and "Surprise me". */
export const ShowMore = ({ hidden, onShowMore, overlap }: ShowMoreProps) => {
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
    <div className={overlap ? 'relative -mt-10' : 'mt-12'}>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={onShowMore}
          className={clsxm(buttonClassName, 'border-white/20 hover:border-white/60')}
        >
          More to explore
        </button>
        <button
          type="button"
          onClick={surprise}
          className={clsxm(buttonClassName, 'border-accent/70 hover:border-accent')}
        >
          Surprise me
        </button>
      </div>

      {period && <p className="text-text-secondary mt-3 text-center text-[13px]">{`Next up: ${period}`}</p>}
    </div>
  )
}
