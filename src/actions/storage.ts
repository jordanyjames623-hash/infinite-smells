'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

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

// SEC-014: lista cerrada estricta (sin fallback `image/*`: SVG y cualquier
// otro image/* no listado quedan fuera) + verificación de magic bytes y
// extensión derivada del MIME (nunca del nombre que manda el cliente).
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
}

function sniffImage(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false
  const ascii = (from: number, to: number) => buffer.subarray(from, to).toString('ascii')
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
  }
  if (mimeType === 'image/gif') {
    return buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38
  }
  if (mimeType === 'image/webp') {
    return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
  }
  if (mimeType === 'image/avif' || mimeType === 'image/heic') {
    if (ascii(4, 8) !== 'ftyp') return false
    return ['avif', 'avis', 'heic', 'heix', 'heim', 'heis', 'mif1', 'msf1'].includes(ascii(8, 12))
  }
  return false
}

// Super-admin de plataforma con el mismo idiom que serverAuth.ts.
function isPlatformSuperAdmin(userEmail: string | undefined, profile: any): boolean {
  return Boolean(
    profile?.is_super_admin ||
      userEmail === 'admin@infinitesmells.com' ||
      userEmail === 'jordanyjames623@gmail.com',
  )
}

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

    // SEC-014: si viene productId, la empresa del producto manda.
    let productCompanyId: string | null = null
    if (productId) {
      const { data: prod } = await admin
        .from('products')
        .select('company_id')
        .eq('id', productId)
        .maybeSingle()
      if (!prod) {
        return { success: false, error: 'Producto no encontrado' }
      }
      const tenantAuth = await verifyServerTenantAccess(prod.company_id)
      if (!tenantAuth.authorized || (!prod.company_id && !tenantAuth.isSuperAdmin)) {
        return { success: false, error: 'No autorizado' }
      }
      productCompanyId = prod.company_id
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return { success: false, error: 'El archivo excede el tamaño máximo permitido de 10MB' }
    }

    const mimeType = (file.type || '').toLowerCase()
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
      return { success: false, error: 'Tipo de archivo no permitido. Solo se admiten imágenes (WEBP, PNG, JPG, GIF).' }
    }

    const ext = MIME_TO_EXT[mimeType] || 'webp'
    const targetFolder = productId && /^[0-9a-f-]{10,40}$/i.test(productId) ? productId : 'catalog'
    const filePath = `${targetFolder}/${Date.now()}-${Math.random().toString(36).substring(2, 7)}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // SEC-014: el contenido debe corresponder al MIME declarado.
    if (!sniffImage(buffer, mimeType)) {
      return { success: false, error: 'El contenido del archivo no corresponde a una imagen válida' }
    }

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
      let linkQuery = admin.from('products').update({ image_url: publicUrl }).eq('id', productId)
      if (productCompanyId) {
        linkQuery = linkQuery.eq('company_id', productCompanyId)
      }
      await linkQuery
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
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
      return { success: false, error: 'Formato de imagen no permitido' }
    }

    // SEC-014: el companyId de FormData se verifica, nunca se confía.
    const targetCompId = companyId || profile.default_company_id
    if (!targetCompId) {
      return { success: false, error: 'No se pudo determinar la empresa' }
    }
    const tenantAuthBrand = await verifyServerTenantAccess(targetCompId)
    if (!tenantAuthBrand.authorized) {
      return { success: false, error: 'No autorizado' }
    }
    const ext = MIME_TO_EXT[mimeType] || 'webp'
    const fileName = `branding/logo-${targetCompId}-${Date.now()}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // SEC-014: el contenido debe corresponder al MIME declarado.
    if (!sniffImage(buffer, mimeType)) {
      return { success: false, error: 'El contenido del archivo no corresponde a una imagen válida' }
    }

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
    if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
      return { success: false, error: 'El comprobante debe ser una imagen válida (JPG, PNG, WEBP)' }
    }

    const admin = getAdminClient()

    // SEC-013: la subida exige un pedido pendiente con su token de checkout
    // (el carrito crea el pedido ANTES de subir el comprobante) + rate limit
    // por IP del edge para frenar el abuso del bucket como hosting.
    const orderNumberRaw = formData.get('orderNumber') as string | null
    const checkoutToken = formData.get('checkoutToken') as string | null
    const orderNum = Number(orderNumberRaw)
    if (!orderNumberRaw || isNaN(orderNum) || orderNum <= 0 || !checkoutToken?.trim()) {
      return { success: false, error: 'No autorizado' }
    }
    const { data: pendingOrder } = await admin
      .from('orders')
      .select('id, status, checkout_token')
      .eq('order_number', orderNum)
      .maybeSingle()
    if (
      !pendingOrder ||
      pendingOrder.status !== 'pending' ||
      pendingOrder.checkout_token !== checkoutToken.trim()
    ) {
      return { success: false, error: 'No autorizado' }
    }
    const receiptLimit = await checkRateLimit('receipt', getClientIp(), 20, 60 * 60 * 1000)
    if (!receiptLimit.allowed) {
      return { success: false, error: 'Demasiados comprobantes desde esta conexión. Intenta más tarde.' }
    }

    const ext = MIME_TO_EXT[mimeType] || 'webp'
    const cleanName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // SEC-014: el contenido debe corresponder al MIME declarado.
    if (!sniffImage(buffer, mimeType)) {
      return { success: false, error: 'El contenido del archivo no corresponde a una imagen válida' }
    }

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

    // SEC-013: bucket privado: nunca URL pública; firmada de 7 días para
    // el mensaje de WhatsApp y las notas del pedido (el panel regenera
    // URLs cortas bajo demanda con getReceiptSignedUrlAction).
    const { data: signed, error: signErr } = await admin.storage
      .from('receipts')
      .createSignedUrl(upData.path, 7 * 24 * 60 * 60)
    if (signErr || !signed?.signedUrl) {
      return { success: false, error: 'No se pudo generar el enlace del comprobante' }
    }

    return {
      success: true,
      publicUrl: signed.signedUrl,
      signedUrl: signed.signedUrl,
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
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active || !['admin', 'manager'].includes(profile.role)) {
      return { success: false, error: 'Acceso denegado' }
    }

    if (!path || typeof path !== 'string') {
      return { success: false, error: 'Ruta de archivo no válida' }
    }

    const cleanPath = path.replace(/^product-images\//, '').trim()
    if (cleanPath.includes('..')) {
      return { success: false, error: 'Ruta de archivo no válida' }
    }

    // SEC-014: la empresa manda según el prefijo de la ruta.
    if (cleanPath.startsWith('branding/logo-')) {
      const brandMatch = cleanPath.match(/^branding\/logo-([0-9a-f-]{36})-/)
      const brandCompanyId = brandMatch?.[1] ?? null
      const tenantAuthDel = await verifyServerTenantAccess(brandCompanyId)
      if (!tenantAuthDel.authorized || (!brandCompanyId && !tenantAuthDel.isSuperAdmin)) {
        return { success: false, error: 'No autorizado' }
      }
    } else if (/^[0-9a-f-]{36}\//i.test(cleanPath)) {
      const delProductId = cleanPath.split('/')[0]
      const { data: delProd } = await admin
        .from('products')
        .select('company_id')
        .eq('id', delProductId)
        .maybeSingle()
      const delCompanyId = delProd?.company_id ?? null
      const tenantAuthDel = await verifyServerTenantAccess(delCompanyId)
      if (!tenantAuthDel.authorized || (!delCompanyId && !tenantAuthDel.isSuperAdmin)) {
        return { success: false, error: 'No autorizado' }
      }
    } else {
      // catalog/ y rutas sin empresa: solo super-admin de plataforma.
      if (!isPlatformSuperAdmin(user.email, profile)) {
        return { success: false, error: 'No autorizado' }
      }
    }
    const { error } = await admin.storage.from('product-images').remove([cleanPath])

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar imagen' }
  }
}

/**
 * SEC-013: genera una URL firmada corta (1 h) para ver un comprobante desde
 * el panel. Solo personal con acceso a la empresa del pedido que referencia
 * el comprobante (o super-admin). Sin pedido que lo referencie, solo
 * super-admin.
 */
export async function getReceiptSignedUrlAction(path: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()
    if (!user) return { success: false, error: 'No autorizado' }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()
    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado' }
    }

    const cleanPath = String(path || '')
      .replace(/^receipts\//, '')
      .trim()
    if (!cleanPath || cleanPath.includes('..')) {
      return { success: false, error: 'Ruta no válida' }
    }

    const { data: order } = await admin
      .from('orders')
      .select('company_id, receipt_url')
      .ilike('receipt_url', `%${cleanPath}%`)
      .maybeSingle()

    if (!isPlatformSuperAdmin(user.email, profile)) {
      if (!order) {
        return { success: false, error: 'No autorizado' }
      }
      const tenantAuth = await verifyServerTenantAccess(order.company_id)
      if (!tenantAuth.authorized) {
        return { success: false, error: 'No autorizado' }
      }
    }

    const { data: signed, error: signErr } = await admin.storage
      .from('receipts')
      .createSignedUrl(cleanPath, 60 * 60)
    if (signErr || !signed?.signedUrl) {
      return { success: false, error: 'No se pudo generar el enlace' }
    }
    return { success: true, signedUrl: signed.signedUrl }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}
