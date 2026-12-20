import { photoLoader } from '@afilmory/data'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { getPrivateShareSlug, isPrivateShare } from '~/lib/private-share'

import { ActionIconButton } from './utils'

/**
 * "Download all" (.zip) button, shown only on private share pages (/?s=<secret>).
 * The header only renders it on desktop-sized screens.
 */
export const PrivateDownloadAllButton = () => {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  if (!isPrivateShare()) return null

  const handleDownloadAll = async () => {
    if (busyRef.current) return

    // Always the whole share, whatever filters or sorting are active.
    const photos = photoLoader.getPhotos()
    if (photos.length === 0) return

    const { countShareZips, downloadSharePhotosZip } = await import('~/lib/download-share-zip')

    // Big galleries come as several zip files. Say so first, because the browser
    // may also ask to allow multiple downloads.
    const zipCount = countShareZips(photos)
    if (zipCount > 1 && !window.confirm(t('photo.downloadAllConfirm', { count: photos.length, zips: zipCount }))) {
      return
    }

    busyRef.current = true
    setBusy(true)

    const toastId = toast.loading(t('photo.downloadAllProgress', { batch: 1, batches: zipCount, done: 0, total: photos.length }))

    try {
      const result = await downloadSharePhotosZip(
        photos,
        getPrivateShareSlug() || 'photos',
        ({ done, total, batch, batches }) => {
          toast.loading(t('photo.downloadAllProgress', { batch, batches, done, total }), { id: toastId })
        },
      )

      if (result.failed > 0) {
        toast.warning(t('photo.downloadAllPartial', { failed: result.failed, added: result.added }), { id: toastId, duration: 20_000 })
      }
      else if (result.unstripped > 0) {
        toast.info(t('photo.downloadAllUnstripped', { count: result.unstripped }), { id: toastId, duration: 10_000 })
      }
      else {
        toast.success(t('photo.downloadAllDone', { count: result.added, zips: result.zips }), { id: toastId, duration: 8000 })
      }
    }
    catch (error) {
      console.error('Failed to download all photos:', error)
      toast.error(t('photo.downloadAllError'), { id: toastId })
    }
    finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <ActionIconButton
      icon={busy ? 'i-mingcute-loading-3-line animate-spin' : 'i-mingcute-download-2-line'}
      title={t('photo.downloadAll')}
      onClick={handleDownloadAll}
    />
  )
}
