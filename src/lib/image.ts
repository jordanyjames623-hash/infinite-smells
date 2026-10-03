export function optimizeImage(url?: string | null): string {
  if (!url) return ''
  return url.replace('/storage/v1/render/image/public/', '/storage/v1/object/public/')
}

export {
  compressImage,
  compressImageWithStats,
  type CompressImageOptions,
  type CompressionResult,
} from './imageCompression'

