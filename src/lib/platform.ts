import { Capacitor } from '@capacitor/core'
import { Clipboard } from '@capacitor/clipboard'
import { Browser } from '@capacitor/browser'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export const nativeAndroid = Capacitor.getPlatform() === 'android'
export const androidRecoveryUrl = 'com.nammacable.app://auth/recovery'

export async function copyText(value: string) {
  if (nativeAndroid) await Clipboard.write({ string: value })
  else await navigator.clipboard.writeText(value)
}

export async function openExternal(url: string) {
  const target = new URL(url)
  if (target.protocol !== 'https:') throw new Error('Invalid external address')
  if (nativeAndroid) await Browser.open({ url: target.href })
  else window.open(target.href, '_blank', 'noopener,noreferrer')
}

export async function shareText(title: string, text: string) {
  if (nativeAndroid) await Share.share({ title, text })
  else if (navigator.share) await navigator.share({ title, text })
  else await copyText(text)
}

export async function exportCsv(filename: string, csv: string) {
  if (nativeAndroid) {
    const path = 'reports/' + filename
    const files = await Filesystem.readdir({ path: 'reports', directory: Directory.Cache }).catch(() => ({ files: [] }))
    await Promise.all(files.files.filter((file) => file.mtime < Date.now() - 86400000)
      .map((file) => Filesystem.deleteFile({ path: 'reports/' + file.name, directory: Directory.Cache }).catch(() => {})))
    const file = await Filesystem.writeFile({ path, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true })
    await Share.share({ title: filename, files: [file.uri] })
    return
  }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
