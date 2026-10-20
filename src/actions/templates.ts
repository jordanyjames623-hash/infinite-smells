'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import { registrarAuditoria } from '@/lib/audit'
import { invalidatePublicCache } from '@/lib/data'
import type { VisualTemplate } from '@/lib/types'

export interface CreateTemplateInput {
  name: string
  description?: string
  logo_url?: string
  primary_color: string
  secondary_color?: string
  accent_color?: string
  font_family?: string
  banner_url?: string
  preview_url?: string
  is_active?: boolean
}

export interface UpdateTemplateInput {
  name?: string
  description?: string
  logo_url?: string
  primary_color?: string
  secondary_color?: string
  accent_color?: string
  font_family?: string
  banner_url?: string
  preview_url?: string
  is_active?: boolean
}

/**
 * Lista las plantillas disponibles.
 * - Si es Super-Admin: Retorna todas las plantillas (activas e inactivas) con conteo de asignaciones.
 * - Si es usuario de empresa: Retorna únicamente las plantillas asignadas a su empresa activa.
 */
export async function listTemplatesAction(companyId?: string) {
  try {
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()
    const isSuperAdmin = Boolean(auth.isSuperAdmin)
    const effectiveCompanyId = auth.effectiveCompanyId

    if (isSuperAdmin && !companyId) {
      // Super Admin: ver todas las plantillas
      const { data: templates, error } = await admin
        .from('templates')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        // Fallback si la tabla aún no existe o hay error temporal
        return { success: true, templates: [] as VisualTemplate[], isSuperAdmin: true }
      }

      // Obtener conteo de asignaciones por plantilla
      const { data: assignments } = await admin
        .from('company_templates')
        .select('template_id, company_id')

      const assignCounts: Record<string, number> = {}
      ;(assignments || []).forEach((a) => {
        assignCounts[a.template_id] = (assignCounts[a.template_id] || 0) + 1
      })

      return {
        success: true,
        templates: (templates || []) as VisualTemplate[],
        assignCounts,
        isSuperAdmin: true,
      }
    }

    // Cliente (o consulta filtrada para una empresa específica):
    const targetCompId = companyId || effectiveCompanyId
    if (!targetCompId) {
      return { success: false, error: 'Identificador de empresa no resuelto' }
    }

    // 1 y 2. Obtener en paralelo los IDs de plantillas asignadas y la plantilla activa de la empresa
    const [assignedRes, compRes] = await Promise.all([
      admin
        .from('company_templates')
        .select('template_id')
        .eq('company_id', targetCompId),
      admin
        .from('companies')
        .select('active_template_id')
        .eq('id', targetCompId)
        .maybeSingle(),
    ])

    if (assignedRes.error) {
      return { success: true, templates: [] as VisualTemplate[], activeTemplateId: null, isSuperAdmin }
    }

    const assignedIds = (assignedRes.data || []).map((r) => r.template_id)
    if (assignedIds.length === 0) {
      return {
        success: true,
        templates: [] as VisualTemplate[],
        activeTemplateId: compRes.data?.active_template_id || null,
        isSuperAdmin,
      }
    }

    // 3. Obtener los detalles de las plantillas asignadas activas
    const { data: templates, error: tmplErr } = await admin
      .from('templates')
      .select('*')
      .in('id', assignedIds)
      .eq('is_active', true)
      .order('name')

    if (tmplErr) {
      return { success: false, error: tmplErr.message }
    }

    return {
      success: true,
      templates: (templates || []) as VisualTemplate[],
      activeTemplateId: compRes.data?.active_template_id || null,
      isSuperAdmin,
    }
  } catch (err: any) {
    console.error('Error en listTemplatesAction:', err)
    return { success: false, error: err.message || 'Error al listar plantillas' }
  }
}

/**
 * Crea una nueva plantilla visual (Solo Super-Admin).
 */
export async function createTemplateAction(input: CreateTemplateInput) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede crear plantillas' }
    }

    if (!input.name?.trim()) {
      return { success: false, error: 'El nombre de la plantilla es obligatorio' }
    }
    if (!input.primary_color?.trim()) {
      return { success: false, error: 'El color primario es obligatorio' }
    }

    const admin = getAdminClient()
    const payload = {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      logo_url: input.logo_url?.trim() || null,
      primary_color: input.primary_color.trim(),
      secondary_color: input.secondary_color?.trim() || null,
      accent_color: input.accent_color?.trim() || null,
      font_family: input.font_family?.trim() || 'Inter',
      banner_url: input.banner_url?.trim() || null,
      preview_url: input.preview_url?.trim() || null,
      is_active: input.is_active !== undefined ? input.is_active : true,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = await admin
      .from('templates')
      .insert(payload)
      .select()
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'CREATE',
      registro_id: data.id,
      detalle: { nombre: data.name, primario: data.primary_color },
    })

    return { success: true, template: data as VisualTemplate }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al crear plantilla' }
  }
}

/**
 * Actualiza una plantilla existente (Solo Super-Admin).
 */
export async function updateTemplateAction(id: string, input: UpdateTemplateInput) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede editar plantillas' }
    }

    if (!id) return { success: false, error: 'ID de plantilla requerido' }

    const admin = getAdminClient()
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    }

    if (input.name !== undefined) updatePayload.name = input.name.trim()
    if (input.description !== undefined) updatePayload.description = input.description?.trim() || null
    if (input.logo_url !== undefined) updatePayload.logo_url = input.logo_url?.trim() || null
    if (input.primary_color !== undefined) updatePayload.primary_color = input.primary_color.trim()
    if (input.secondary_color !== undefined) updatePayload.secondary_color = input.secondary_color?.trim() || null
    if (input.accent_color !== undefined) updatePayload.accent_color = input.accent_color?.trim() || null
    if (input.font_family !== undefined) updatePayload.font_family = input.font_family?.trim() || 'Inter'
    if (input.banner_url !== undefined) updatePayload.banner_url = input.banner_url?.trim() || null
    if (input.preview_url !== undefined) updatePayload.preview_url = input.preview_url?.trim() || null
    if (input.is_active !== undefined) updatePayload.is_active = input.is_active

    const { data: prev } = await admin.from('templates').select('*').eq('id', id).maybeSingle()

    const { error } = await admin
      .from('templates')
      .update(updatePayload)
      .eq('id', id)

    if (error) {
      return { success: false, error: error.message }
    }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'UPDATE',
      registro_id: id,
      old_values: prev || undefined,
      detalle: updatePayload,
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar plantilla' }
  }
}

/**
 * Alterna el estado activo/inactivo de una plantilla (Solo Super-Admin).
 */
export async function toggleTemplateActiveAction(id: string, is_active: boolean) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede activar o desactivar plantillas' }
    }

    const admin = getAdminClient()
    const { error } = await admin
      .from('templates')
      .update({ is_active, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'UPDATE',
      registro_id: id,
      detalle: { is_active },
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al cambiar estado de plantilla' }
  }
}

/**
 * Elimina una plantilla (Solo Super-Admin).
 */
export async function deleteTemplateAction(id: string) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede eliminar plantillas' }
    }

    const admin = getAdminClient()

    // 1. Obtener datos previos para auditoría
    const { data: prev } = await admin.from('templates').select('name').eq('id', id).maybeSingle()

    // 2. Limpiar active_template_id en empresas que la tuvieran activa
    await admin.from('companies').update({ active_template_id: null }).eq('active_template_id', id)

    // 3. Borrar asignaciones en company_templates
    await admin.from('company_templates').delete().eq('template_id', id)

    // 4. Borrar la plantilla
    const { error } = await admin.from('templates').delete().eq('id', id)
    if (error) return { success: false, error: error.message }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'DELETE',
      registro_id: id,
      detalle: { nombre: prev?.name || id },
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al eliminar plantilla' }
  }
}

/**
 * Obtiene los IDs de las plantillas asignadas a una empresa específica (Solo Super-Admin).
 */
export async function getCompanyTemplateAssignmentsAction(companyId: string) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Acceso exclusivo de Super Administrador' }
    }

    const admin = getAdminClient()
    const { data, error } = await admin
      .from('company_templates')
      .select('template_id')
      .eq('company_id', companyId)

    if (error) return { success: false, error: error.message, templateIds: [] }

    return {
      success: true,
      templateIds: (data || []).map((r) => r.template_id),
    }
  } catch (err: any) {
    return { success: false, error: err.message, templateIds: [] }
  }
}

/**
 * Asigna qué plantillas puede ver una empresa (Solo Super-Admin).
 */
export async function assignTemplatesToCompanyAction(companyId: string, templateIds: string[]) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede asignar plantillas a empresas' }
    }

    if (!companyId) return { success: false, error: 'Identificador de empresa requerido' }

    const admin = getAdminClient()

    // 1. Eliminar asignaciones actuales
    await admin.from('company_templates').delete().eq('company_id', companyId)

    // 2. Insertar nuevas asignaciones si hay seleccionadas
    const validIds = Array.from(new Set(templateIds.filter(Boolean)))
    if (validIds.length > 0) {
      const rowsToInsert = validIds.map((tId) => ({
        company_id: companyId,
        template_id: tId,
      }))
      const { error: insErr } = await admin.from('company_templates').insert(rowsToInsert)
      if (insErr) {
        return { success: false, error: insErr.message }
      }
    }

    // 3. Si la empresa tenía una plantilla activa que ya no está entre las asignadas, desvincularla
    const { data: comp } = await admin
      .from('companies')
      .select('active_template_id, name')
      .eq('id', companyId)
      .maybeSingle()

    if (comp?.active_template_id && !validIds.includes(comp.active_template_id)) {
      await admin.from('companies').update({ active_template_id: null }).eq('id', companyId)
    }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'UPDATE',
      registro_id: companyId,
      detalle: {
        empresa: comp?.name || companyId,
        plantillas_asignadas_count: validIds.length,
        template_ids: validIds,
      },
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al asignar plantillas' }
  }
}

/**
 * Activa una plantilla para una empresa.
 * - Si es Super-Admin: Puede activar cualquier plantilla en cualquier empresa.
 * - Si es Cliente: Solo puede activar una plantilla si pertenece a su empresa Y está asignada en `company_templates`.
 * ¡Nunca se confía ciegamente en el cliente!
 */
export async function setActiveTemplateAction(companyId: string, templateId: string | null) {
  try {
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()
    const targetCompanyId = auth.effectiveCompanyId || companyId
    const isSuperAdmin = Boolean(auth.isSuperAdmin)

    // Si intenta deseleccionar (quitar plantilla activa y volver al diseño clásico)
    if (!templateId) {
      const { error: updErr } = await admin
        .from('companies')
        .update({ active_template_id: null })
        .eq('id', targetCompanyId)

      if (updErr) return { success: false, error: updErr.message }

      await registrarAuditoria({
        modulo: 'plantillas',
        accion: 'UPDATE',
        registro_id: targetCompanyId,
        detalle: { accion: 'desactivar_plantilla', active_template_id: null },
      })

      invalidatePublicCache(targetCompanyId)

      return { success: true, message: 'Diseño predeterminado clásico activado' }
    }

    // Validación estricta para clientes: verificar que la plantilla esté asignada
    if (!isSuperAdmin) {
      const { data: isAssigned } = await admin
        .from('company_templates')
        .select('template_id')
        .eq('company_id', targetCompanyId)
        .eq('template_id', templateId)
        .maybeSingle()

      if (!isAssigned) {
        return {
          success: false,
          error: 'Acceso denegado: Esta plantilla no está asignada a tu negocio. Contacta al soporte para habilitarla.',
        }
      }
    }

    // Verificar que la plantilla exista y esté activa
    const { data: tmpl, error: tmplErr } = await admin
      .from('templates')
      .select('id, name, is_active')
      .eq('id', templateId)
      .maybeSingle()

    if (tmplErr || !tmpl) {
      return { success: false, error: 'La plantilla seleccionada no existe' }
    }

    if (!tmpl.is_active && !isSuperAdmin) {
      return { success: false, error: 'Esta plantilla se encuentra desactivada temporalmente' }
    }

    // Asignar plantilla activa
    const { error: updErr } = await admin
      .from('companies')
      .update({ active_template_id: templateId })
      .eq('id', targetCompanyId)

    if (updErr) return { success: false, error: updErr.message }

    await registrarAuditoria({
      modulo: 'plantillas',
      accion: 'UPDATE',
      registro_id: targetCompanyId,
      detalle: {
        accion: 'activar_plantilla',
        template_id: templateId,
        nombre_plantilla: tmpl.name,
      },
    })

    invalidatePublicCache(targetCompanyId)

    return { success: true, message: `Plantilla "${tmpl.name}" activada exitosamente` }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al cambiar plantilla activa' }
  }
}

/**
 * Guarda una imagen aprobada (generada por IA o subida) en Supabase Storage (bucket product-images/templates/)
 * y retorna su URL pública accesible. Solo Super-Admin.
 */
export async function uploadTemplateAssetAction(params: {
  base64Data: string
  mimeType?: string
  filename?: string
}) {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return { success: false, error: 'Solo el Super Administrador puede subir assets de plantilla' }
    }

    const { base64Data, mimeType = 'image/jpeg', filename } = params
    if (!base64Data) {
      return { success: false, error: 'Datos de imagen requeridos' }
    }

    // Remover prefijo data:image/...;base64, si viene incluido
    const cleanBase64 = base64Data.replace(/^data:image\/[a-z]+;base64,/, '')
    const buffer = Buffer.from(cleanBase64, 'base64')

    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg'
    const cleanName = (filename || 'template-asset').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase()
    const filePath = `templates/${Date.now()}-${cleanName}.${ext}`

    const admin = getAdminClient()
    const { data: upData, error: upErr } = await admin.storage
      .from('product-images')
      .upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
      })

    if (upErr) {
      return { success: false, error: upErr.message }
    }

    const { data: pubData } = admin.storage.from('product-images').getPublicUrl(upData.path)

    return {
      success: true,
      publicUrl: pubData.publicUrl,
      path: upData.path,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al subir asset de plantilla' }
  }
}
