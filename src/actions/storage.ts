'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
]

const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024 // 10MB

/**
 * Sube una imagen de producto a Supabase Storage (bucket product-images)
 * desde el servidor usando service_role con validación estricta de rol de personal/admin.
 */
export async function uploadProductImageAction(formData: FormData) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Inicia sesión como administrador' }
    }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Cuenta de usuario inactiva' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para gestionar imágenes de productos' }
    }

    const file = formData.get('file') as File | null
    const productId = formData.get('productId') as string | null

    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, error: 'No se recibió ningún archivo de imagen válido' }
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return { success: false, error: 'El archivo excede el tamaño máximo permitido de 10MB' }
    }

    const mimeType = (file.type || '').toLowerCase()
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType) && !mimeType.startsWith('image/')) {
      return { success: false, error: 'Tipo de archivo no permitido. Solo se admiten imágenes (WEBP, PNG, JPG, GIF).' }
    }

    const rawExt = file.name.split('.').pop() || 'webp'
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'webp'
    const targetFolder = productId && /^[0-9a-f-]{10,40}$/i.test(productId) ? productId : 'catalog'
    const filePath = `${targetFolder}/${Date.now()}-${Math.random().toString(36).substring(2, 7)}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { data: upData, error: upErr } = await admin.storage
      .from('product-images')
      .upload(filePath, buffer, {
        contentType: mimeType || 'image/webp',
        upsert: true,
      })

    if (upErr || !upData) {
      console.error('Error subiendo imagen a product-images:', upErr)
      return { success: false, error: upErr?.message || 'Error al guardar la imagen en el almacenamiento' }
    }

    const { data: pub } = admin.storage.from('product-images').getPublicUrl(upData.path)
    const publicUrl = pub?.publicUrl

    // Si se especificó productId válido, vincular inmediatamente a la tabla products
    if (productId && publicUrl) {
      await admin.from('products').update({ image_url: publicUrl }).eq('id', productId)
    }

    return {
      success: true,
      publicUrl,
      path: upData.path,
    }
  } catch (err: any) {
    console.error('Excepción en uploadProductImageAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al subir imagen' }
  }
}

/**
 * Sube el logo o branding de la empresa a Supabase Storage (bucket product-images/branding/)
 * desde el servidor usando service_role con validación de permisos de empresa.
 */
export async function uploadBrandingLogoAction(formData: FormData) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Inicia sesión' }
    }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Cuenta inactiva' }
    }

    const isStaff = ['admin', 'manager'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Solo administradores pueden cambiar el branding' }
    }

    const file = formData.get('file') as File | null
    const companyId = formData.get('companyId') as string | null

    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, error: 'Archivo de logo no válido' }
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return { success: false, error: 'El logo excede el límite de 10MB' }
    }

    const mimeType = (file.type || '').toLowerCase()
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType) && !mimeType.startsWith('image/')) {
      return { success: false, error: 'Formato de imagen no permitido' }
    }

    const targetCompId = companyId || profile.default_company_id || 'default'
    const ext = (file.name.split('.').pop() || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '')
    const fileName = `branding/logo-${targetCompId}-${Date.now()}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { data: upData, error: upErr } = await admin.storage
      .from('product-images')
      .upload(fileName, buffer, {
        contentType: mimeType || 'image/webp',
        upsert: true,
      })

    if (upErr || !upData) {
      console.error('Error subiendo logo de branding:', upErr)
      return { success: false, error: upErr?.message || 'Error al guardar el logo' }
    }

    const { data: pub } = admin.storage.from('product-images').getPublicUrl(upData.path)

    return {
      success: true,
      publicUrl: pub.publicUrl,
      path: upData.path,
    }
  } catch (err: any) {
    console.error('Excepción en uploadBrandingLogoAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al subir logo' }
  }
}

/**
 * Sube un comprobante de transferencia bancaria al bucket receipts
 * de forma segura en el servidor, validando formato y tamaño.
 */
export async function uploadOrderReceiptAction(formData: FormData) {
  try {
    const file = formData.get('file') as File | null

    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, error: 'Archivo de comprobante no válido' }
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return { success: false, error: 'El comprobante excede el límite de 10MB' }
    }

    const mimeType = (file.type || '').toLowerCase()
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType) && !mimeType.startsWith('image/')) {
      return { success: false, error: 'El comprobante debe ser una imagen válida (JPG, PNG, WEBP)' }
    }

    const admin = getAdminClient()
    const ext = (file.name.split('.').pop() || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '')
    const cleanName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { data: upData, error: upErr } = await admin.storage
      .from('receipts')
      .upload(cleanName, buffer, {
        contentType: mimeType || 'image/webp',
        cacheControl: '3600',
        upsert: false,
      })

    if (upErr || !upData) {
      console.warn('Aviso: no se pudo guardar comprobante en storage receipts:', upErr?.message)
      return { success: false, error: upErr?.message || 'Error al guardar el comprobante' }
    }

    const { data: pubData } = admin.storage.from('receipts').getPublicUrl(upData.path)

    return {
      success: true,
      publicUrl: pubData.publicUrl,
      path: upData.path,
    }
  } catch (err: any) {
    console.error('Excepción en uploadOrderReceiptAction:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

/**
 * Elimina una imagen del bucket product-images. Solo personal autorizado.
 */
export async function deleteProductImageAction(path: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado' }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active || !['admin', 'manager'].includes(profile.role)) {
      return { success: false, error: 'Acceso denegado' }
    }

    if (!path || typeof path !== 'string') {
      return { success: false, error: 'Ruta de archivo no válida' }
    }

    const cleanPath = path.replace(/^product-images\//, '').trim()
    const { error } = await admin.storage.from('product-images').remove([cleanPath])

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar imagen' }
  }
}
