const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * The months a group of photos was taken in, e.g. "March 2025", "January – March 2025"
 * or "November 2024 – February 2025". Photos without a readable date are ignored.
 */
export const formatPeriod = (photos: { dateTaken?: unknown }[]): string => {
  const months = photos
    .map(({ dateTaken }) => (typeof dateTaken === 'string' ? /^\d{4}-(?:0[1-9]|1[0-2])/.exec(dateTaken)?.[0] : undefined))
    .filter((month): month is string => !!month)
    .sort()

  const first = months[0]
  const last = months.at(-1)
  if (!first || !last) {
    return ''
  }

  const name = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]!
  const year = (month: string) => month.slice(0, 4)

  if (first === last) {
    return `${name(first)} ${year(first)}`
  }
  if (year(first) === year(last)) {
    return `${name(first)} – ${name(last)} ${year(last)}`
  }
  return `${name(first)} ${year(first)} – ${name(last)} ${year(last)}`
}
