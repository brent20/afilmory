/**
 * Download every photo of a private share as one .zip file.
 *
 * Each photo goes through the same cleaning as the single-photo download
 * (see download-clean.ts): the original file is kept, all metadata is removed
 * except creator, copyright, contact details, usage terms and orientation.
 *
 * The zip is built in the browser. JPEG files are already compressed, so the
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
  done: number
  total: number
}

export interface ShareZipResult {
  /** Photos that made it into the zip. */
  added: number
  /** Photos that could not be downloaded. */
  failed: number
  /** Non-JPEG files that were added as they are (their metadata could not be removed). */
  unstripped: number
}

/** Classic zip files stop working at 4 GB or 65,535 files. Stay safely below. */
const MAX_ZIP_BYTES = 3.5 * 1024 * 1024 * 1024
const MAX_ZIP_FILES = 65_000
const CONCURRENCY = 3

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

export const isShareZipTooLarge = (photos: ZipPhoto[]): boolean =>
  photos.length > MAX_ZIP_FILES || estimateShareZipBytes(photos) > MAX_ZIP_BYTES

/**
 * Fetch, clean and zip all photos, then start the download.
 * The file is named "<shareName>.zip".
 */
export async function downloadSharePhotosZip(
  photos: ZipPhoto[],
  shareName: string,
  onProgress?: (progress: ShareZipProgress) => void,
): Promise<ShareZipResult> {
  const total = photos.length
  const results: (ZipEntry | null)[] = Array.from({ length: total }, () => null)

  let next = 0
  let done = 0
  let failed = 0
  let unstripped = 0

  onProgress?.({ done, total })

  const worker = async () => {
    while (next < total) {
      const index = next++
      const photo = photos[index]

      try {
        const response = await fetch(photo.originalUrl)

        if (!response.ok) {
          throw new Error(`Download failed (${response.status})`)
        }

        const original = new Uint8Array(await response.arrayBuffer())

        const cleaned = cleanJpeg(original, {
          artist: photo.exif?.Artist || undefined,
          copyright: photo.exif?.Copyright || undefined,
        })

        if (!cleaned) unstripped++

        results[index] = {
          name: fileNameFor(photo),
          data: cleaned ?? original,
        }
      }
      catch (error) {
        failed++
        console.error('Failed to add photo to zip:', photo.id, error)
      }

      done++
      onProgress?.({ done, total })
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()),
  )

  const used = new Set<string>()
  const entries: ZipEntry[] = []

  for (const entry of results) {
    if (!entry) continue
    entries.push({ ...entry, name: uniqueName(entry.name, used) })
  }

  if (entries.length === 0) {
    throw new Error('No photos could be downloaded')
  }

  const blob = buildZip(entries)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `${safeFileName(shareName)}.zip`

  document.body.append(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 60_000)

  return { added: entries.length, failed, unstripped }
}
