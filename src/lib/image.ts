export function optimizeImage(url?: string | null, width = 500, quality = 75): string {
  if (!url) return ''
  // Si la imagen proviene de Supabase Storage, usar el endpoint de transformacion optimizado
  if (url.includes('.supabase.co/storage/v1/object/public/')) {
    const transformed = url.replace(
      '/storage/v1/object/public/',
      '/storage/v1/render/image/public/'
    )
    return `${transformed}?width=${width}&quality=${quality}&format=origin`
  }
  return url
}
