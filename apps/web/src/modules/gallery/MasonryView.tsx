import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useMobile } from '~/hooks/useMobile'
import { GALLERY_GUTTER, GALLERY_SIDE_PADDING } from '~/lib/gallery-layout'
import { getPreviewLayout } from '~/lib/preview-layout'
import type { PhotoManifest } from '~/types/photo'

import type { MasonryRef } from './Masonic'
import { Masonry } from './Masonic'
import { MasonryPhotoItem } from './MasonryPhotoItem'

const AUTO_COLUMN_CONFIG = {
  mobile: 150,
  desktop: 250,
  maxColumns: 8,
}

/** How far the faded previews of the next photos reach below the shown ones, in pixels. */
const PREVIEW_PEEK = { mobile: 140, desktop: 200 }

interface MasonryViewProps {
  photos: PhotoManifest[]
  onRender?: (startIndex: number, stopIndex: number, items: any[]) => void
  scrollToIndex?: number
  /** Only this many photos are shown; the next ones peek out dimmed underneath. */
  shownCount?: number
  onPreviewClick?: () => void
}

export const MasonryView = ({
  photos,
  onRender,
  scrollToIndex,
  shownCount = photos.length,
  onPreviewClick,
}: MasonryViewProps) => {
  const [containerWidth, setContainerWidth] = useState(0)
  const masonryRef = useRef<MasonryRef>(null)
  const isMobile = useMobile()

  // Track the window width
  useEffect(() => {
    const updateContainerWidth = () => {
      setContainerWidth(window.innerWidth)
    }

    updateContainerWidth()
    window.addEventListener('resize', updateContainerWidth)

    return () => {
      window.removeEventListener('resize', updateContainerWidth)
    }
  }, [])

  // Column width is always automatic
  const columnWidth = useMemo(() => {
    const gutter = isMobile ? GALLERY_GUTTER.mobile : GALLERY_GUTTER.desktop
    const sidePadding = isMobile ? GALLERY_SIDE_PADDING.mobile : GALLERY_SIDE_PADDING.desktop
    const availableWidth = containerWidth - sidePadding

    const autoWidth = isMobile ? AUTO_COLUMN_CONFIG.mobile : AUTO_COLUMN_CONFIG.desktop
    if (!isMobile) {
      const { maxColumns } = AUTO_COLUMN_CONFIG
      // On very wide screens, widen the columns so there are never more than maxColumns
      const colCount = Math.floor((availableWidth + gutter) / (autoWidth + gutter))

      if (colCount > maxColumns) {
        return (availableWidth - (maxColumns - 1) * gutter) / maxColumns
      }
    }

    return autoWidth
  }, [isMobile, containerWidth])

  const gutter = isMobile ? GALLERY_GUTTER.mobile : GALLERY_GUTTER.desktop

  const wrapperRef = useRef<HTMLDivElement>(null)
  const [gridWidth, setGridWidth] = useState(0)

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) {
      return
    }
    setGridWidth(wrapper.offsetWidth)
    const observer = new ResizeObserver(() => setGridWidth(wrapper.offsetWidth))
    observer.observe(wrapper)
    return () => observer.disconnect()
  }, [])

  const preview = useMemo(() => {
    if (shownCount >= photos.length || !gridWidth) {
      return null
    }
    return getPreviewLayout({
      aspectRatios: photos.map(photo => photo.aspectRatio),
      shownCount,
      containerWidth: gridWidth,
      minColumnWidth: columnWidth,
      gutter,
      peek: isMobile ? PREVIEW_PEEK.mobile : PREVIEW_PEEK.desktop,
    })
  }, [photos, shownCount, gridWidth, columnWidth, gutter, isMobile])

  const itemCount = preview?.itemCount ?? Math.min(shownCount, photos.length)
  const items = useMemo(() => photos.slice(0, itemCount), [photos, itemCount])

  // The fade only covers the strip below the shown photos, so those stay at full strength.
  const fade = preview
    ? `linear-gradient(#000 calc(100% - ${isMobile ? PREVIEW_PEEK.mobile : PREVIEW_PEEK.desktop}px), transparent)`
    : undefined

  // Previews don't count towards the dates in the header or the position on the timeline.
  const handleRender = useCallback(
    (startIndex: number, stopIndex: number, renderedItems: any[]) => {
      onRender?.(Math.min(startIndex, shownCount - 1), Math.min(stopIndex, shownCount - 1), renderedItems)
    },
    [onRender, shownCount],
  )

  return (
    <div ref={wrapperRef} style={preview ? { height: preview.height, overflow: 'clip', maskImage: fade } : undefined}>
      <Masonry<PhotoManifest>
        ref={masonryRef}
        items={items}
        render={useCallback(
          (props) => {
            if (props.index < shownCount) {
              return <MasonryItem {...props} />
            }
            return <PreviewItem {...props} onClick={onPreviewClick} />
          },
          [shownCount, onPreviewClick],
        )}
        onRender={handleRender}
        columnWidth={columnWidth}
        columnGutter={gutter}
        rowGutter={gutter}
        scrollToIndex={scrollToIndex}
        itemHeightEstimate={400}
        itemKey={useCallback((data, _index) => {
          return data.id
        }, [])}
      />
    </div>
  )
}

/** A dimmed look at a photo that isn't shown yet. Clicking it loads more. */
const PreviewItem = ({ data, width, onClick }: { data: PhotoManifest, width: number, onClick?: () => void }) => (
  // Mouse and touch only: keyboard users have the "More to explore" button.
  <div
    aria-hidden="true"
    onClick={onClick}
    className="cursor-pointer overflow-hidden"
    style={{ width, height: width / data.aspectRatio }}
  >
    <img
      src={data.thumbnailUrl}
      alt=""
      loading="lazy"
      draggable={false}
      className="size-full object-cover opacity-25"
    />
  </div>
)

const MasonryItem = memo(MasonryPhotoItem)
