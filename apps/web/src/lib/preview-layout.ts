export interface PreviewLayout {
  /** How many photos the grid should draw: the shown ones plus enough to fill every column. */
  itemCount: number
  /** Height the grid is cut off at, so that every column ends on the same line. */
  height: number
}

interface Options {
  /** Height divided into width, for every photo in gallery order. */
  aspectRatios: number[]
  /** How many photos are fully shown. */
  shownCount: number
  containerWidth: number
  minColumnWidth: number
  gutter: number
  /** How far the faded previews reach below the tallest column of shown photos. */
  peek: number
}

/**
 * Lays the photos out the way the masonry grid does (each one goes into the shortest column) to work
 * out how many of the next photos are needed to fill the columns down to one straight edge.
 */
export const getPreviewLayout = ({
  aspectRatios,
  shownCount,
  containerWidth,
  minColumnWidth,
  gutter,
  peek,
}: Options): PreviewLayout => {
  const columnCount = Math.max(1, Math.floor((containerWidth + gutter) / (minColumnWidth + gutter)))
  const columnWidth = Math.floor((containerWidth - gutter * (columnCount - 1)) / columnCount)
  // Where the next photo in each column would start
  const columns = Array.from<number>({ length: columnCount }).fill(0)

  const place = (aspectRatio: number) => {
    const shortest = columns.indexOf(Math.min(...columns))
    columns[shortest]! += Math.round(columnWidth / aspectRatio) + gutter
  }

  aspectRatios.slice(0, shownCount).forEach(place)
  const height = Math.max(...columns) - gutter + peek

  let itemCount = Math.min(shownCount, aspectRatios.length)
  while (itemCount < aspectRatios.length && Math.min(...columns) < height) {
    place(aspectRatios[itemCount]!)
    itemCount += 1
  }

  return { itemCount, height }
}
