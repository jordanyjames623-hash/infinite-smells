/**
 * Utilidad de compresión y optimización de imágenes en el cliente (navegador).
 * 
 * Reduce drásticamente el peso de almacenamiento de fotos (de 5MB-15MB a ~60KB-200KB)
 * antes de enviarlas a Supabase Storage, sin pérdida perceptible de calidad visual.
 */

export interface CompressImageOptions {
  /** Ancho máximo en píxeles (por defecto: 1200) */
  maxWidth?: number
  /** Alto máximo en píxeles (por defecto: 1200) */
  maxHeight?: number
  /** Calidad de compresión entre 0 y 1 (por defecto: 0.82) */
  quality?: number
  /** Formato de salida preferido (por defecto: 'image/webp') */
  format?: 'image/webp' | 'image/jpeg'
}

export interface CompressionResult {
  file: File
  originalSize: number
  compressedSize: number
  savedPercent: number
}

/**
 * Comprime un archivo File de imagen utilizando HTML5 Canvas y codificación WebP/JPEG.
 */
export async function compressImage(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  const result = await compressImageWithStats(file, options)
  return result.file
}

/**
 * Comprime un archivo File de imagen y retorna también estadísticas de ahorro de peso.
 */
export async function compressImageWithStats(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressionResult> {
  const {
    maxWidth = 1200,
    maxHeight = 1200,
    quality = 0.82,
    format = 'image/webp',
  } = options

  const originalSize = file.size

  // Si no es un archivo de imagen o es SVG/GIF animado, devolver el archivo original
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      savedPercent: 0,
    }
  }

  // Si no estamos en un entorno con DOM (SSR), devolver archivo original
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      savedPercent: 0,
    }
  }

  return new Promise((resolve) => {
    const reader = new FileReader()

    reader.onerror = () => {
      resolve({
        file,
        originalSize,
        compressedSize: originalSize,
        savedPercent: 0,
      })
    }

    reader.onload = (e) => {
      const img = new Image()

      img.onerror = () => {
        resolve({
          file,
          originalSize,
          compressedSize: originalSize,
          savedPercent: 0,
        })
      }

      img.onload = () => {
        try {
          let { width, height } = img

          // 1. Redimensionamiento inteligente manteniendo proporción de aspecto
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height)
            width = Math.max(1, Math.round(width * ratio))
            height = Math.max(1, Math.round(height * ratio))
          }

          // 2. Dibujar en un Canvas off-screen
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height

          const ctx = canvas.getContext('2d')
          if (!ctx) {
            return resolve({
              file,
              originalSize,
              compressedSize: originalSize,
              savedPercent: 0,
            })
          }

          // Suavizado de imagen de alta calidad
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(img, 0, 0, width, height)

          // 3. Exportar a Blob WebP (o JPEG si no hay soporte)
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                return resolve({
                  file,
                  originalSize,
                  compressedSize: originalSize,
                  savedPercent: 0,
                })
              }

              // Si el navegador no soportó WebP y devolvió PNG, intentar con JPEG
              if (format === 'image/webp' && blob.type !== 'image/webp') {
                canvas.toBlob(
                  (fallbackBlob) => {
                    if (!fallbackBlob) {
                      return resolve({
                        file,
                        originalSize,
                        compressedSize: originalSize,
                        savedPercent: 0,
                      })
                    }

                    const fallbackName = file.name.replace(/\.[^/.]+$/, '') + '.jpg'
                    const fallbackFile = new File([fallbackBlob], fallbackName, {
                      type: fallbackBlob.type,
                      lastModified: Date.now(),
                    })

                    const savedPercent = Math.max(
                      0,
                      Math.round(((originalSize - fallbackBlob.size) / originalSize) * 100)
                    )

                    resolve({
                      file: fallbackFile,
                      originalSize,
                      compressedSize: fallbackBlob.size,
                      savedPercent,
                    })
                  },
                  'image/jpeg',
                  quality
                )
                return
              }

              // Extensión y tipo según el blob generado
              const isWebp = blob.type === 'image/webp'
              const ext = isWebp ? '.webp' : '.jpg'
              const newFileName = file.name.replace(/\.[^/.]+$/, '') + ext

              const compressedFile = new File([blob], newFileName, {
                type: blob.type,
                lastModified: Date.now(),
              })

              const savedPercent = Math.max(
                0,
                Math.round(((originalSize - blob.size) / originalSize) * 100)
              )

              resolve({
                file: compressedFile,
                originalSize,
                compressedSize: blob.size,
                savedPercent,
              })
            },
            format,
            quality
          )
        } catch (err) {
          console.warn('Error en compresión de imagen, usando original:', err)
          resolve({
            file,
            originalSize,
            compressedSize: originalSize,
            savedPercent: 0,
          })
        }
      }

      img.src = e.target?.result as string
    }

    reader.readAsDataURL(file)
  })
}
