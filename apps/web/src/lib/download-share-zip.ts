/**
 * Download every photo of a private share as .zip files.
 *
 * Each photo goes through the same cleaning as the single-photo download
 * (see download-clean.ts): the original file is kept, all metadata is removed
 * except creator, copyright, contact details, usage terms and orientation.
 *
 * Big galleries are split into batches of about 150 MB per zip (by file size only,
 * with no limit on the number of photos). Each batch is fetched, zipped, downloaded and released from
 * memory before the next one starts. Every photo is fetched with a timeout and
 * automatic retries, and photos that still fail are tried once more at the end
 * of their batch and then listed in MISSING_FILES.txt in the last zip.
 *
 * The zips are built in the browser. JPEG files are already compressed, so a
 * zip simply "stores" them without compressing, which is fast and needs no
 * extra library.
 */
import { cleanJpeg } from './download-clean'

interface ZipPhoto {
  id: string
  originalUrl: string
  size?: number
  exif?: {
    Artist?: string | null
    Copyright?: string | null
  } | null
}

interface ZipEntry {
  name: string
  data: Uint8Array
}

export interface ShareZipProgress {
  /** Photos finished so far, across all zips. */
  done: number
  total: number
  /** The zip being prepared (1-based). */
  batch: number
  batches: number
}

export interface ShareZipResult {
  /** Photos that made it into a zip. */
  added: number
  /** Photos that could not be downloaded, even after retries. */
  failed: number
  /** Non-JPEG files that were added as they are (their metadata could not be removed). */
  unstripped: number
  /** Number of zip files that were downloaded. */
  zips: number
}

export interface ShareZipOptions {
  /** Optional max photos per zip. No limit by default. */
  batchSize?: number
  /** Max total original size per zip, in bytes (when photo sizes are known). */
  batchBytes?: number
  /** Photos fetched at the same time. */
  concurrency?: number
  /** Give up on one request after this long. */
  timeoutMs?: number
  /** Tries per photo, per pass. */
  attempts?: number
  /** First wait before a retry. It doubles each time. */
  retryDelayMs?: number
  /** Wait before the last-chance pass over failed photos. */
  retryPassDelayMs?: number
  /** Wait between two zip downloads, so browsers do not block them. */
  batchGapMs?: number
}

const DEFAULTS: Required<ShareZipOptions> = {
  batchSize: Infinity,
  batchBytes: 150 * 1024 * 1024,
  concurrency: 3,
  timeoutMs: 60_000,
  attempts: 3,
  retryDelayMs: 1000,
  retryPassDelayMs: 3000,
  batchGapMs: 1500,
}

/** Used for photos with no known size, so a gallery without sizes still gets split. */
const UNKNOWN_SIZE_BYTES = 3 * 1024 * 1024

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const textEncoder = new TextEncoder()

const crcTable = (() => {
  const table = new Uint32Array(256)

  for (let n = 0; n < 256; n++) {
    let c = n

    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xED_B8_83_20 ^ (c >>> 1) : c >>> 1
    }

    table[n] = c >>> 0
  }

  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xFF_FF_FF_FF

  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8)
  }

  return (crc ^ 0xFF_FF_FF_FF) >>> 0
}

/** Build an uncompressed ("stored") zip file. */
function buildZip(entries: ZipEntry[]): Blob {
  const now = new Date()

  const dosTime
    = (now.getHours() << 11)
    | (now.getMinutes() << 5)
    | Math.floor(now.getSeconds() / 2)

  const dosDate
    = ((Math.max(now.getFullYear(), 1980) - 1980) << 9)
    | ((now.getMonth() + 1) << 5)
    | now.getDate()

  const parts: BlobPart[] = []
  const central: Uint8Array[] = []

  let offset = 0

  for (const entry of entries) {
    const name = textEncoder.encode(entry.name)
    const crc = crc32(entry.data)
    const size = entry.data.length

    // Local file header
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)

    lv.setUint32(0, 0x04_03_4B_50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x08_00, true) // file names are UTF-8
    lv.setUint16(8, 0, true) // stored, no compression
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    local.set(name, 30)

    // Central directory header
    const dir = new Uint8Array(46 + name.length)
    const dv = new DataView(dir.buffer)

    dv.setUint32(0, 0x02_01_4B_50, true)
    dv.setUint16(4, 20, true)
    dv.setUint16(6, 20, true)
    dv.setUint16(8, 0x08_00, true)
    dv.setUint16(10, 0, true)
    dv.setUint16(12, dosTime, true)
    dv.setUint16(14, dosDate, true)
    dv.setUint32(16, crc, true)
    dv.setUint32(20, size, true)
    dv.setUint32(24, size, true)
    dv.setUint16(28, name.length, true)
    dv.setUint16(30, 0, true)
    dv.setUint16(32, 0, true)
    dv.setUint16(34, 0, true)
    dv.setUint16(36, 0, true)
    dv.setUint32(38, 0, true)
    dv.setUint32(42, offset, true)
    dir.set(name, 46)

    central.push(dir)
    parts.push(local as BlobPart, entry.data as BlobPart)

    offset += local.length + size
  }

  const centralSize = central.reduce((sum, item) => sum + item.length, 0)

  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)

  ev.setUint32(0, 0x06_05_4B_50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  for (const item of central) parts.push(item as BlobPart)
  parts.push(end as BlobPart)

  return new Blob(parts, { type: 'application/zip' })
}

const fileNameFor = (photo: ZipPhoto): string => {
  try {
    const last = new URL(
      photo.originalUrl,
      window.location.href,
    ).pathname.split('/').pop() || ''

    const decoded = decodeURIComponent(last)

    if (decoded.includes('.')) return decoded
  }
  catch {}

  return `${photo.id}.jpg`
}

/** Keep names unique inside the zip: photo.jpg, photo (2).jpg, ... */
function uniqueName(name: string, used: Set<string>): string {
  const key = (value: string) => value.toLowerCase()

  if (!used.has(key(name))) {
    used.add(key(name))
    return name
  }

  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''

  let n = 2

  while (used.has(key(`${base} (${n})${ext}`))) n++

  const candidate = `${base} (${n})${ext}`
  used.add(key(candidate))

  return candidate
}

const safeFileName = (value: string): string =>
  value.replaceAll(/[^\w.-]+/g, '_').replaceAll(/^_+|_+$/g, '') || 'photos'

/** Total size of the originals, in bytes (0 when sizes are not known). */
export const estimateShareZipBytes = (photos: ZipPhoto[]): number =>
  photos.reduce((sum, photo) => sum + (photo.size || 0), 0)

/** Split photos into zip-sized groups: max N photos or ~X bytes, whichever comes first. */
export function splitIntoBatches<T extends { size?: number }>(
  photos: T[],
  options: Pick<ShareZipOptions, 'batchSize' | 'batchBytes'> = {},
): T[][] {
  const maxCount = options.batchSize ?? DEFAULTS.batchSize
  const maxBytes = options.batchBytes ?? DEFAULTS.batchBytes

  const batches: T[][] = []
  let current: T[] = []
  let bytes = 0

  for (const photo of photos) {
    const size = photo.size || UNKNOWN_SIZE_BYTES

    if (current.length > 0 && (current.length >= maxCount || bytes + size > maxBytes)) {
      batches.push(current)
      current = []
      bytes = 0
    }

    current.push(photo)
    bytes += size
  }

  if (current.length > 0) batches.push(current)

  return batches
}

class FatalFetchError extends Error {}

/** Fetch one file with a timeout and automatic retries (network errors, 408, 429, 5xx). */
async function fetchBytes(url: string, opts: Required<ShareZipOptions>): Promise<Uint8Array> {
  let lastError: unknown

  for (let attempt = 0; attempt < opts.attempts; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs)

    try {
      const response = await fetch(url, { signal: controller.signal })

      if (!response.ok) {
        const retryable = response.status === 408 || response.status === 429 || response.status >= 500

        if (!retryable) throw new FatalFetchError(`Download failed (${response.status})`)

        throw new Error(`Download failed (${response.status})`)
      }

      return new Uint8Array(await response.arrayBuffer())
    }
    catch (error) {
      lastError = error

      if (error instanceof FatalFetchError) break
    }
    finally {
      clearTimeout(timer)
    }

    if (attempt < opts.attempts - 1) await sleep(opts.retryDelayMs * 2 ** attempt)
  }

  throw lastError instanceof Error ? lastError : new Error('Download failed')
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = fileName

  document.body.append(link)
  link.click()
  link.remove()

  // Give the browser time to start saving, then release the memory.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const zipFileName = (shareName: string, batch: number, batches: number): string => {
  const base = safeFileName(shareName)

  if (batches === 1) return `${base}.zip`

  const width = String(batches).length
  const pad = (value: number) => String(value).padStart(width, '0')

  return `${base}-part-${pad(batch)}-of-${pad(batches)}.zip`
}

/** How many zip files a gallery will be split into. */
export const countShareZips = (photos: ZipPhoto[], options: ShareZipOptions = {}): number =>
  splitIntoBatches(photos, options).length

/**
 * Fetch, clean and zip all photos in batches, downloading one zip per batch.
 * A single-batch gallery is named "<shareName>.zip"; larger ones
 * "<shareName>-part-1-of-8.zip" and so on.
 */
export async function downloadSharePhotosZip(
  photos: ZipPhoto[],
  shareName: string,
  onProgress?: (progress: ShareZipProgress) => void,
  options: ShareZipOptions = {},
): Promise<ShareZipResult> {
  const opts: Required<ShareZipOptions> = { ...DEFAULTS, ...options }
  const batches = splitIntoBatches(photos, opts)
  const total = photos.length

  let done = 0
  let added = 0
  let unstripped = 0
  let zips = 0

  const missing: string[] = []

  for (const [batchIndex, batch] of batches.entries()) {
    const isLast = batchIndex === batches.length - 1
    const results: (ZipEntry | null)[] = Array.from({ length: batch.length }, () => null)
    const failedIndexes: number[] = []

    const report = () => onProgress?.({ done, total, batch: batchIndex + 1, batches: batches.length })

    report()

    const fetchOne = async (index: number): Promise<boolean> => {
      const photo = batch[index]

      try {
        const original = await fetchBytes(photo.originalUrl, opts)

        const cleaned = cleanJpeg(original, {
          artist: photo.exif?.Artist || undefined,
          copyright: photo.exif?.Copyright || undefined,
        })

        if (!cleaned) unstripped++

        results[index] = { name: fileNameFor(photo), data: cleaned ?? original }

        return true
      }
      catch (error) {
        console.error('Failed to fetch photo for zip:', photo.id, error)

        return false
      }
    }

    // Pass 1: a few photos at a time.
    let next = 0

    const worker = async () => {
      while (next < batch.length) {
        const index = next++

        if (await fetchOne(index)) {
          done++
          report()
        }
        else {
          failedIndexes.push(index)
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(opts.concurrency, batch.length) }, () => worker()),
    )

    // Pass 2: last chance for the failures, one at a time after a short pause.
    if (failedIndexes.length > 0) {
      await sleep(opts.retryPassDelayMs)

      for (const index of failedIndexes.sort((a, b) => a - b)) {
        if (!(await fetchOne(index))) {
          missing.push(fileNameFor(batch[index]))
        }

        done++
        report()
      }
    }

    const used = new Set<string>()
    const entries: ZipEntry[] = []

    for (const entry of results) {
      if (!entry) continue
      entries.push({ ...entry, name: uniqueName(entry.name, used) })
    }

    added += entries.length

    if (isLast && missing.length > 0 && added > 0) {
      const note = [
        'These photos could not be downloaded. Please try again later.',
        '',
        ...missing,
        '',
      ].join('\r\n')

      entries.push({
        name: uniqueName('MISSING_FILES.txt', used),
        data: textEncoder.encode(note),
      })
    }

    if (entries.length === 0) continue

    // Wait between downloads so the browser does not treat them as a flood.
    if (zips > 0) await sleep(opts.batchGapMs)

    triggerDownload(buildZip(entries), zipFileName(shareName, batchIndex + 1, batches.length))
    zips++

    // Release this batch before starting the next one.
    results.fill(null)
    entries.length = 0
  }

  if (added === 0) {
    throw new Error('No photos could be downloaded')
  }

  return { added, failed: missing.length, unstripped, zips }
}
