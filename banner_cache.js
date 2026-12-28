import fs from 'fs'
import path from 'path'
import { prepareWAMessageMedia } from 'baileys'

const bufCache = new Map()
const mediaCache = new Map()

export function clearBannerCache(number) {
  bufCache.delete(number)
  mediaCache.delete(number)
}

export function getBannerBuffer(number) {
  const bp = path.join('./sessions', number, 'banner.jpg')
  if (!fs.existsSync(bp)) return null
  let buf = bufCache.get(number)
  if (!buf) {
    buf = fs.readFileSync(bp)
    bufCache.set(number, buf)
  }
  return buf
}

export async function getBannerMedia(number, sock) {
  const buf = getBannerBuffer(number)
  if (!buf) return null
  const c = mediaCache.get(number)
  if (c && Date.now() - c.t < 1800000) return c.media
  const media = await prepareWAMessageMedia({ image: buf }, { upload: sock.waUploadToServer })
  mediaCache.set(number, { t: Date.now(), media })
  return media
}
