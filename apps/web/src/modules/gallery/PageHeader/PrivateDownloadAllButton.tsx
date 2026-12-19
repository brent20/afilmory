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

    const { downloadSharePhotosZip, estimateShareZipBytes, isShareZipTooLarge } = await import('~/lib/download-share-zip')

    if (isShareZipTooLarge(photos)) {
      toast.error(t('photo.downloadAllTooLarge'))
      return
    }

    // Very large shares can use a lot of memory, so check first.
    const gigabytes = estimateShareZipBytes(photos) / 1024 / 1024 / 1024
    if (gigabytes > 1.5 && !window.confirm(t('photo.downloadAllConfirm', { size: gigabytes.toFixed(1) }))) {
      return
    }

    busyRef.current = true
    setBusy(true)

    const toastId = toast.loading(t('photo.downloadAllProgress', { done: 0, total: photos.length }))

    try {
      const result = await downloadSharePhotosZip(
        photos,
        getPrivateShareSlug() || 'photos',
        ({ done, total }) => {
          toast.loading(t('photo.downloadAllProgress', { done, total }), { id: toastId })
        },
      )

      if (result.failed > 0) {
        toast.warning(t('photo.downloadAllPartial', { failed: result.failed, added: result.added }), { id: toastId })
      }
      else if (result.unstripped > 0) {
        toast.info(t('photo.downloadAllUnstripped', { count: result.unstripped }), { id: toastId })
      }
      else {
        toast.success(t('photo.downloadAllDone'), { id: toastId })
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
