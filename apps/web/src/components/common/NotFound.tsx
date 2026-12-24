import { isFeaturedPhoto, photoLoader } from '@afilmory/data'
import { Button, LinearBorderContainer } from '@afilmory/ui'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { photoAltText } from '~/lib/photo-alt'

// A random featured photo (Lightroom keyword "featured-work") for the background. Photos shaped like
// the visitor's screen are preferred, so phones get vertical shots and less gets cropped off.
const pickBackdrop = () => {
  const featured = photoLoader.getPhotos().filter(isFeaturedPhoto)
  const isTallScreen = window.innerHeight > window.innerWidth
  const sameShape = featured.filter(photo => (photo.height > photo.width) === isTallScreen)
  const choices = sameShape.length > 0 ? sameShape : featured
  return choices[Math.floor(Math.random() * choices.length)]
}

export const NotFound = () => {
  const location = useLocation()
  const navigate = useNavigate()

  // Chosen once, so the photo doesn't change while the page is open.
  const [photo] = useState(pickBackdrop)
  const [loadedId, setLoadedId] = useState<string | null>(null)

  return (
    <div className="bg-background text-text relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden">
      {photo && (
        <div className="absolute inset-0 -z-10">
          {/* The small thumbnail shows right away; the full-size photo fades in over it. */}
          <img src={photo.thumbnailUrl} alt="" className="absolute inset-0 size-full object-cover" />
          <img
            src={photo.originalUrl}
            alt={photoAltText(photo)}
            onLoad={() => setLoadedId(photo.id)}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-700 ${
              loadedId === photo.id ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <div className="absolute inset-0 bg-black/30" />
        </div>
      )}

      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <LinearBorderContainer>
          <div className="bg-background/75 relative w-full max-w-[520px] border border-white/5 p-8 backdrop-blur-xl sm:p-10">
            <p className="text-text-tertiary mb-3 text-xs font-semibold tracking-[0.55em] uppercase">404</p>
            <h1 className="mb-4 text-3xl font-bold tracking-tight sm:text-4xl">Photo Not Found</h1>
            <p className="text-text-secondary mb-3 text-base leading-relaxed">
              The photo you're looking for doesn't exist. It may have been moved or deleted.
            </p>
            <p className="text-text-tertiary mb-6 text-sm break-all">
              Current path:
              {' '}
              <span className="text-text font-medium">{location.pathname}</span>
            </p>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button variant="primary" className="glassmorphic-btn flex-1" onClick={() => navigate('/')}>
                Back to Home
              </Button>
              <Button variant="ghost" className="flex-1" onClick={() => navigate(-1)}>
                Go Back
              </Button>
            </div>
          </div>
        </LinearBorderContainer>
      </div>

      {photo && (
        <Link
          to={`/photos/${photo.id}`}
          className="mr-4 mb-4 self-end rounded-full bg-black/60 px-4 py-2 text-sm text-white backdrop-blur-md hover:bg-black/80"
        >
          View this photo →
        </Link>
      )}
    </div>
  )
}
