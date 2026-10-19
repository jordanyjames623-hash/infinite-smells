'use client'

export const dynamic = 'force-dynamic'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Palette,
  Sparkles,
  Plus,
  Trash2,
  Edit2,
  Check,
  CheckCircle2,
  X,
  XCircle,
  Eye,
  Building2,
  Send,
  RotateCcw,
  Upload,
  Image as ImageIcon,
  Layers,
  Wand2,
  RefreshCw,
  ExternalLink,
  Shield,
  Loader2,
  Sliders,
  Store,
} from 'lucide-react'
import { Badge, LiquidCard, Loading, Modal } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import {
  listTemplatesAction,
  createTemplateAction,
  updateTemplateAction,
  toggleTemplateActiveAction,
  deleteTemplateAction,
  assignTemplatesToCompanyAction,
  getCompanyTemplateAssignmentsAction,
  uploadTemplateAssetAction,
  setActiveTemplateAction,
} from '@/actions/templates'
import { loadSuperAdminDataAction } from '@/actions/saas'
import type { VisualTemplate, Company } from '@/lib/types'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content?: string
  imageData?: {
    imageUrl: string
    base64Data: string
    mimeType: string
    prompt: string
  }
  referenceAnalysis?: {
    palette: { primary: string; secondary: string; accent: string }
    typography: { fontFamily: string; styleDescription: string }
    logo?: { imageUrl: string; base64Data: string; mimeType: string; prompt: string } | null
    banner?: { imageUrl: string; base64Data: string; mimeType: string; prompt: string } | null
    referenceImageUrl?: string
  }
  isGenerating?: boolean
  error?: string
}

const FONT_OPTIONS = [
  'Inter',
  'Cormorant Garamond',
  'Playfair Display',
  'Montserrat',
  'Poppins',
  'Cinzel',
  'Lora',
]

export default function SuperAdminPlantillasPage() {
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind?: 'ok' | 'err' } | null>(null)
  const [activeTab, setActiveTab] = useState<'templates' | 'assignments' | 'ai'>('templates')

  function toast(msg: string, kind?: 'ok' | 'err') {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3500)
  }

  // Carga de Plantillas y Empresas
  const data = useLoad(async () => {
    const [tmplRes, saasRes] = await Promise.all([
      listTemplatesAction(),
      loadSuperAdminDataAction(),
    ])

    const templates = (tmplRes.templates || []) as VisualTemplate[]
    const companies = (saasRes.companies || []) as Company[]
    const assignCounts = tmplRes.assignCounts || {}

    return { templates, companies, assignCounts }
  }, [])

  const templates = data.data?.templates ?? []
  const companies = data.data?.companies ?? []
  const assignCounts = data.data?.assignCounts ?? {}

  // Modal Crear / Editar Plantilla
  const [modalFormOpen, setModalFormOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<VisualTemplate | null>(null)
  const [formBusy, setFormBusy] = useState(false)
  const [formValues, setFormValues] = useState({
    name: '',
    description: '',
    logo_url: '',
    primary_color: '#0d381e',
    secondary_color: '#1b5e20',
    accent_color: '#d4af37',
    font_family: 'Cormorant Garamond',
    banner_url: '',
    preview_url: '',
    is_active: true,
  })

  // Modal Asignar Empresas para una Plantilla específica
  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [targetTemplateForAssign, setTargetTemplateForAssign] = useState<VisualTemplate | null>(null)
  const [selectedCompanyIdsForTemplate, setSelectedCompanyIdsForTemplate] = useState<string[]>([])
  const [assignBusy, setAssignBusy] = useState(false)

  // Asignaciones por Empresa (Pestaña 2)
  const [selectedCompanyForManage, setSelectedCompanyForManage] = useState<Company | null>(null)
  const [assignedTemplateIdsForCompany, setAssignedTemplateIdsForCompany] = useState<string[]>([])
  const [companyManageBusy, setCompanyManageBusy] = useState(false)

  // Estado del Diseñador IA (Pestaña 3)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        '¡Hola JC! Soy tu Diseñador IA. Descríbeme qué tipo de imagen deseas para tu plantilla (ej: "Logo dorado circular con hojas de laurel y frasco de perfume en fondo negro" o "Banner panorámico con fragancias de lujo en mármol esmeralda") y generaré el arte con IA.',
    },
  ])
  const [promptInput, setPromptInput] = useState('')
  const [aiGenerating, setAiGenerating] = useState(false)
  const [aiAspectRatio, setAiAspectRatio] = useState<'1:1' | '16:9' | '4:3'>('1:1')
  const [savingAssetBusy, setSavingAssetBusy] = useState(false)
  const chatBottomRef = useRef<HTMLDivElement>(null)
  const refImageInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  function handleOpenCreate(preloadedImage?: { url: string; target: 'logo' | 'banner' | 'preview' }) {
    setEditingTemplate(null)
    setFormValues({
      name: '',
      description: '',
      logo_url: preloadedImage?.target === 'logo' ? preloadedImage.url : '',
      primary_color: '#0d381e',
      secondary_color: '#1b5e20',
      accent_color: '#d4af37',
      font_family: 'Cormorant Garamond',
      banner_url: preloadedImage?.target === 'banner' ? preloadedImage.url : '',
      preview_url: preloadedImage?.target === 'preview' ? preloadedImage.url : '',
      is_active: true,
    })
    setModalFormOpen(true)
  }

  function handleOpenEdit(t: VisualTemplate) {
    setEditingTemplate(t)
    setFormValues({
      name: t.name || '',
      description: t.description || '',
      logo_url: t.logo_url || '',
      primary_color: t.primary_color || '#0d381e',
      secondary_color: t.secondary_color || '#1b5e20',
      accent_color: t.accent_color || '#d4af37',
      font_family: t.font_family || 'Cormorant Garamond',
      banner_url: t.banner_url || '',
      preview_url: t.preview_url || '',
      is_active: t.is_active,
    })
    setModalFormOpen(true)
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault()
    if (!formValues.name.trim()) return toast('El nombre es obligatorio', 'err')
    if (!formValues.primary_color.trim()) return toast('El color primario es obligatorio', 'err')

    setFormBusy(true)
    try {
      if (editingTemplate) {
        const res = await updateTemplateAction(editingTemplate.id, formValues)
        if (!res.success) throw new Error(res.error)
        toast(`Plantilla "${formValues.name}" actualizada con éxito`)
      } else {
        const res = await createTemplateAction(formValues)
        if (!res.success) throw new Error(res.error)
        toast(`Plantilla "${formValues.name}" creada con éxito`)
      }

      setModalFormOpen(false)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al guardar plantilla', 'err')
    } finally {
      setFormBusy(false)
    }
  }

  async function handleToggleActive(t: VisualTemplate) {
    const nextState = !t.is_active
    try {
      const res = await toggleTemplateActiveAction(t.id, nextState)
      if (!res.success) throw new Error(res.error)
      toast(`Plantilla ${nextState ? 'activada' : 'desactivada'}`)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al cambiar estado', 'err')
    }
  }

  async function handleDeleteTemplate(t: VisualTemplate) {
    if (!confirm(`¿Estás seguro de que deseas eliminar permanentemente la plantilla "${t.name}"?`)) {
      return
    }

    try {
      const res = await deleteTemplateAction(t.id)
      if (!res.success) throw new Error(res.error)
      toast(`Plantilla "${t.name}" eliminada`)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al eliminar plantilla', 'err')
    }
  }

  // Abrir modal para asignar una plantilla a varias empresas
  async function handleOpenAssignTemplateModal(t: VisualTemplate) {
    setTargetTemplateForAssign(t)
    setAssignBusy(true)
    setAssignModalOpen(true)

    try {
      // Recorrer empresas para ver cuáles tienen esta plantilla asignada
      const assignedCompIds: string[] = []
      for (const comp of companies) {
        const res = await getCompanyTemplateAssignmentsAction(comp.id)
        const tIds: string[] = res.success && res.templateIds ? res.templateIds : []
        if (tIds.includes(t.id)) {
          assignedCompIds.push(comp.id)
        }
      }
      setSelectedCompanyIdsForTemplate(assignedCompIds)
    } catch (err) {
      console.warn('Error cargando asignaciones:', err)
    } finally {
      setAssignBusy(false)
    }
  }

  async function handleSaveTemplateAssignments(e: React.FormEvent) {
    e.preventDefault()
    if (!targetTemplateForAssign) return

    setAssignBusy(true)
    try {
      for (const comp of companies) {
        const res = await getCompanyTemplateAssignmentsAction(comp.id)
        const currentIds: string[] = res.success && res.templateIds ? res.templateIds : []
        const shouldHave = selectedCompanyIdsForTemplate.includes(comp.id)

        let nextIds: string[] = []
        if (shouldHave && !currentIds.includes(targetTemplateForAssign.id)) {
          nextIds = [...currentIds, targetTemplateForAssign.id]
          await assignTemplatesToCompanyAction(comp.id, nextIds)
        } else if (!shouldHave && currentIds.includes(targetTemplateForAssign.id)) {
          nextIds = currentIds.filter((id) => id !== targetTemplateForAssign.id)
          await assignTemplatesToCompanyAction(comp.id, nextIds)
        }
      }

      toast('Asignaciones de empresas guardadas con éxito')
      setAssignModalOpen(false)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al guardar asignaciones', 'err')
    } finally {
      setAssignBusy(false)
    }
  }

  // Gestionar plantillas de una empresa seleccionada (Pestaña 2)
  async function handleSelectCompanyForManage(c: Company) {
    setSelectedCompanyForManage(c)
    setCompanyManageBusy(true)
    try {
      const res = await getCompanyTemplateAssignmentsAction(c.id)
      if (res.success && res.templateIds) {
        setAssignedTemplateIdsForCompany(res.templateIds)
      } else {
        setAssignedTemplateIdsForCompany([])
      }
    } catch {
      setAssignedTemplateIdsForCompany([])
    } finally {
      setCompanyManageBusy(false)
    }
  }

  async function handleSaveCompanyAssignedTemplates() {
    if (!selectedCompanyForManage) return
    setCompanyManageBusy(true)
    try {
      const res = await assignTemplatesToCompanyAction(
        selectedCompanyForManage.id,
        assignedTemplateIdsForCompany,
      )
      if (!res.success) throw new Error(res.error)
      toast(`Plantillas de "${selectedCompanyForManage.name}" actualizadas`)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al asignar', 'err')
    } finally {
      setCompanyManageBusy(false)
    }
  }

  // Enviar mensaje al Diseñador IA (Pestaña 3)
  async function handleSendAiPrompt(customPrompt?: string) {
    const text = (customPrompt || promptInput).trim()
    if (!text || aiGenerating) return

    const userMsgId = `user-${Date.now()}`
    const aiMsgId = `ai-${Date.now()}`

    setChatMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text },
      { id: aiMsgId, role: 'assistant', isGenerating: true },
    ])
    setPromptInput('')
    setAiGenerating(true)

    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text, aspectRatio: aiAspectRatio }),
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo generar la imagen')
      }

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                isGenerating: false,
                content: `Aquí tienes la imagen generada para: "${text}"`,
                imageData: {
                  imageUrl: data.imageUrl,
                  base64Data: data.base64Data,
                  mimeType: data.mimeType,
                  prompt: text,
                },
              }
            : m,
        ),
      )
    } catch (err: any) {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                isGenerating: false,
                error: err.message || 'Error al generar la imagen',
              }
            : m,
        ),
      )
    } finally {
      setAiGenerating(false)
    }
  }

  // Subir imagen de referencia y extraer plantilla multimodal (Punto 5.1)
  async function handleUploadReferenceImage(file: File) {
    if (!file || aiGenerating) return

    const userMsgId = `user-ref-${Date.now()}`
    const aiMsgId = `ai-ref-${Date.now()}`

    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = reader.result as string
      const base64Data = dataUrl.split(',')[1]

      setChatMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: 'user',
          content: `Imagen de referencia subida: "${file.name}". Extrayendo paleta, tipografía de Google Fonts y diseño de marca.`,
          imageData: {
            imageUrl: dataUrl,
            base64Data,
            mimeType: file.type || 'image/jpeg',
            prompt: file.name,
          },
        },
        {
          id: aiMsgId,
          role: 'assistant',
          isGenerating: true,
          content: 'Analizando imagen de referencia con Gemini multimodal y generando identidad visual (colores, tipografía, logo y banner)…',
        },
      ])

      setAiGenerating(true)

      try {
        const res = await fetch('/api/admin/ai/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'analyze-reference',
            imageBase64: base64Data,
            mimeType: file.type || 'image/jpeg',
          }),
        })

        const data = await res.json()
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'No se pudo analizar la imagen de referencia')
        }

        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  isGenerating: false,
                  content: '¡Análisis completado! He extraído la identidad visual de la imagen de referencia:',
                  referenceAnalysis: {
                    palette: data.palette,
                    typography: data.typography,
                    logo: data.logo,
                    banner: data.banner,
                    referenceImageUrl: dataUrl,
                  },
                }
              : m,
          ),
        )
      } catch (err: any) {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  isGenerating: false,
                  error: err.message || 'Error al analizar la imagen de referencia',
                }
              : m,
          ),
        )
      } finally {
        setAiGenerating(false)
      }
    }

    reader.readAsDataURL(file)
  }

  // Usar plantilla completa extraída (colores, fuente, logo y banner)
  async function handleUseCompleteExtractedTemplate(
    analysis: NonNullable<ChatMessage['referenceAnalysis']>,
  ) {
    setSavingAssetBusy(true)
    toast('Guardando imágenes aprobadas en Storage…')

    try {
      let logoUrl = ''
      let bannerUrl = ''

      if (analysis.logo?.base64Data) {
        const upLogo = await uploadTemplateAssetAction({
          base64Data: analysis.logo.base64Data,
          mimeType: analysis.logo.mimeType,
          filename: 'extracted-logo',
        })
        if (upLogo.success && upLogo.publicUrl) logoUrl = upLogo.publicUrl
      }

      if (analysis.banner?.base64Data) {
        const upBanner = await uploadTemplateAssetAction({
          base64Data: analysis.banner.base64Data,
          mimeType: analysis.banner.mimeType,
          filename: 'extracted-banner',
        })
        if (upBanner.success && upBanner.publicUrl) bannerUrl = upBanner.publicUrl
      }

      setEditingTemplate(null)
      setFormValues({
        name: '',
        description: `Plantilla inspirada en imagen de referencia. Estilo: ${analysis.typography.styleDescription}`,
        logo_url: logoUrl,
        banner_url: bannerUrl,
        preview_url: '',
        primary_color: analysis.palette.primary,
        secondary_color: analysis.palette.secondary,
        accent_color: analysis.palette.accent,
        font_family: analysis.typography.fontFamily,
        is_active: true,
      })

      setActiveTab('templates')
      setModalFormOpen(true)
      toast('¡Plantilla lista con colores, tipografía, logo y banner!')
    } catch (err: any) {
      toast(err.message || 'Error al procesar plantilla', 'err')
    } finally {
      setSavingAssetBusy(false)
    }
  }

  // Descartar imagen en el chat
  function handleDiscardAiImage(msgId: string) {
    setChatMessages((prev) => prev.filter((m) => m.id !== msgId))
    toast('Imagen descartada')
  }

  // Usar imagen aprobada en plantilla
  async function handleUseAiImageInTemplate(
    msg: ChatMessage,
    targetField: 'logo' | 'banner' | 'preview',
  ) {
    if (!msg.imageData) return
    setSavingAssetBusy(true)
    toast('Subiendo imagen al Storage de Supabase…')

    try {
      const uploadRes = await uploadTemplateAssetAction({
        base64Data: msg.imageData.base64Data,
        mimeType: msg.imageData.mimeType,
        filename: `ai-${targetField}`,
      })

      if (!uploadRes.success || !uploadRes.publicUrl) {
        throw new Error(uploadRes.error || 'Error al subir imagen al bucket de Supabase')
      }

      toast('¡Imagen guardada en Storage! Abriendo formulario de plantilla…')
      setActiveTab('templates')
      handleOpenCreate({ url: uploadRes.publicUrl, target: targetField })
    } catch (err: any) {
      toast(err.message || 'No se pudo guardar la imagen', 'err')
    } finally {
      setSavingAssetBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#07130b] text-sand-50 p-6 sm:p-10 relative isolate">
      {/* Toast Alert */}
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl transition ${
            toastMsg.kind === 'err'
              ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
          }`}
        >
          {toastMsg.msg}
        </div>
      )}

      {/* Capas ambientales de profundidad Liquid Glass */}
      <div aria-hidden className="fixed inset-0 -z-10 pointer-events-none">
        <div className="absolute top-0 right-1/4 h-[30rem] w-[30rem] rounded-full bg-army-700/20 blur-[160px]" />
        <div className="absolute bottom-0 left-10 h-96 w-96 rounded-full bg-emerald-900/15 blur-[140px]" />
      </div>

      <div className="max-w-7xl mx-auto space-y-8">
        {/* CABECERA */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="flex items-center gap-3">
            <Link
              href="/super-admin"
              className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-sand-200 hover:bg-white/10 transition"
              title="Volver al Centro de Control SaaS"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Palette className="h-6 w-6 text-emerald-400" />
                <h1 className="font-display text-3xl font-semibold text-sand-50">
                  Estudio de Plantillas Visuales
                </h1>
                <Badge tone="green">Super Admin</Badge>
              </div>
              <p className="mt-1 text-xs text-sand-200/60">
                Diseño, gestión y asignación de identidades visuales exclusivas para los catálogos de tus clientes.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 border border-purple-400/30 cursor-pointer"
            >
              <Wand2 size={15} />
              <span>Diseñador IA con Gemini</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenCreate()}
              className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400/30 cursor-pointer"
            >
              <Plus size={16} />
              <span>Crear Plantilla</span>
            </button>
          </div>
        </div>

        {/* NAVEGACIÓN POR PESTAÑAS */}
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'templates'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
            }`}
          >
            <Layers size={14} />
            <span>Plantillas del Sistema ({templates.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('assignments')}
            className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'assignments'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
            }`}
          >
            <Building2 size={14} />
            <span>Asignación por Empresa ({companies.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
              activeTab === 'ai'
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
            }`}
          >
            <Sparkles size={14} />
            <span>Diseñador IA con Gemini</span>
          </button>
        </div>

        {data.loading && !data.data ? (
          <Loading />
        ) : (
          <div>
            {/* ================= PESTAÑA 1: PLANTILLAS DEL SISTEMA ================= */}
            {activeTab === 'templates' && (
              <div className="space-y-6 animate-fade-in">
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {templates.map((t) => {
                    const assignedCount = assignCounts[t.id] || 0
                    return (
                      <div
                        key={t.id}
                        className="rounded-3xl border border-white/10 bg-white/[0.03] overflow-hidden backdrop-blur-xl flex flex-col justify-between hover:border-white/20 transition-all duration-300 shadow-lift"
                      >
                        {/* Cabecera visual de la plantilla */}
                        <div
                          className="relative h-44 w-full p-4 flex flex-col justify-between border-b border-white/10"
                          style={{
                            background: t.banner_url
                              ? `url(${t.banner_url}) center/cover no-repeat`
                              : `linear-gradient(135deg, ${t.primary_color}ee 0%, ${t.secondary_color || t.primary_color}99 100%)`,
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 bg-black/40 backdrop-blur-md px-3 py-1 rounded-full border border-white/20">
                              {t.logo_url ? (
                                <img
                                  src={t.logo_url}
                                  alt="Logo"
                                  className="h-6 w-6 rounded-full object-cover border border-white/40"
                                />
                              ) : (
                                <div className="h-6 w-6 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-bold text-white">
                                  PL
                                </div>
                              )}
                              <span
                                className="text-xs font-bold text-white truncate max-w-[120px]"
                                style={{ fontFamily: t.font_family || 'inherit' }}
                              >
                                {t.name}
                              </span>
                            </div>

                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                t.is_active
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              }`}
                            >
                              {t.is_active ? 'Activa' : 'Pausada'}
                            </span>
                          </div>

                          <div className="bg-black/50 backdrop-blur-md rounded-2xl p-2.5 border border-white/15 flex items-center justify-between">
                            <div>
                              <span className="text-[10px] text-white/60 block">Estilo de Botón</span>
                              <span className="text-[11px] font-bold text-white">Vista Previa</span>
                            </div>
                            <div
                              className="px-3 py-1 rounded-xl text-[10px] font-bold text-white shadow-sm"
                              style={{
                                backgroundColor: t.primary_color,
                                borderColor: t.accent_color || 'transparent',
                                borderWidth: '1px',
                              }}
                            >
                              Comprar
                            </div>
                          </div>
                        </div>

                        {/* Contenido de la plantilla */}
                        <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display text-lg font-bold text-sand-50">{t.name}</h3>
                              {t.font_family && (
                                <span className="text-[10px] font-mono text-sand-200/50 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                                  {t.font_family}
                                </span>
                              )}
                            </div>

                            {t.description && (
                              <p className="text-xs text-sand-200/60 line-clamp-2 leading-relaxed">
                                {t.description}
                              </p>
                            )}

                            {/* Muestra de Colores */}
                            <div className="pt-2">
                              <span className="text-[10px] uppercase font-bold tracking-wider text-sand-200/40 block mb-1.5">
                                Colores Configurados
                              </span>
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                  <span
                                    className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                    style={{ backgroundColor: t.primary_color }}
                                  />
                                  <span className="text-[10px] font-mono text-sand-200/80">
                                    {t.primary_color}
                                  </span>
                                </div>
                                {t.secondary_color && (
                                  <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                    <span
                                      className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                      style={{ backgroundColor: t.secondary_color }}
                                    />
                                    <span className="text-[10px] font-mono text-sand-200/80">
                                      {t.secondary_color}
                                    </span>
                                  </div>
                                )}
                                {t.accent_color && (
                                  <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                    <span
                                      className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                      style={{ backgroundColor: t.accent_color }}
                                    />
                                    <span className="text-[10px] font-mono text-sand-200/80">
                                      {t.accent_color}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Pie de tarjeta con acciones */}
                          <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenAssignTemplateModal(t)}
                              className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Building2 size={13} />
                              <span>{assignedCount} {assignedCount === 1 ? 'empresa' : 'empresas'}</span>
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleActive(t)}
                                title={t.is_active ? 'Pausar plantilla' : 'Activar plantilla'}
                                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-sand-200 hover:text-white transition cursor-pointer"
                              >
                                {t.is_active ? <Check size={14} className="text-emerald-400" /> : <X size={14} className="text-rose-400" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenEdit(t)}
                                title="Editar plantilla"
                                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-sand-200 hover:text-white transition cursor-pointer"
                              >
                                <Edit2 size={14} />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteTemplate(t)}
                                title="Eliminar plantilla"
                                className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* ================= PESTAÑA 2: ASIGNACIÓN POR EMPRESA ================= */}
            {activeTab === 'assignments' && (
              <div className="grid gap-6 lg:grid-cols-[340px_1fr] animate-fade-in">
                {/* Lista de Empresas */}
                <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-4">
                  <h3 className="font-display text-sm font-bold text-sand-50 uppercase tracking-wider">
                    Empresas Clientes
                  </h3>
                  <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-1">
                    {companies.map((c) => {
                      const isSelected = selectedCompanyForManage?.id === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectCompanyForManage(c)}
                          className={`w-full text-left p-3 rounded-2xl border transition flex items-center justify-between cursor-pointer ${
                            isSelected
                              ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200 shadow-sm'
                              : 'border-white/5 bg-white/[0.02] hover:bg-white/5 text-sand-200/80'
                          }`}
                        >
                          <div>
                            <span className="font-bold text-xs block text-sand-50">{c.name}</span>
                            <span className="text-[10px] text-sand-200/50 font-mono">
                              {c.slug} · Plan {c.plan_id || 'free'}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-emerald-400">
                            →
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Panel de Asignación de Plantillas para la Empresa Seleccionada */}
                <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-6">
                  {selectedCompanyForManage ? (
                    <div className="space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-emerald-400 font-mono">
                            Configuración de Acceso a Plantillas
                          </span>
                          <h2 className="font-display text-xl font-bold text-sand-50 mt-0.5">
                            {selectedCompanyForManage.name}
                          </h2>
                          <p className="text-xs text-sand-200/60 mt-0.5">
                            Marca qué plantillas podrá ver y activar este cliente desde su panel administrativo.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={handleSaveCompanyAssignedTemplates}
                          disabled={companyManageBusy}
                          className="btn-primary py-2.5 px-5 text-xs font-bold cursor-pointer disabled:opacity-50 shadow-lift shrink-0"
                        >
                          {companyManageBusy ? 'Guardando…' : 'Guardar Asignaciones'}
                        </button>
                      </div>

                      {/* Lista de Checkboxes de Plantillas */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {templates.map((t) => {
                          const isAssigned = assignedTemplateIdsForCompany.includes(t.id)
                          return (
                            <label
                              key={t.id}
                              className={`flex items-start gap-3 p-4 rounded-2xl border transition cursor-pointer select-none ${
                                isAssigned
                                  ? 'border-emerald-500/40 bg-emerald-950/20 shadow-sm'
                                  : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.04]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isAssigned}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setAssignedTemplateIdsForCompany((prev) => [...prev, t.id])
                                  } else {
                                    setAssignedTemplateIdsForCompany((prev) =>
                                      prev.filter((id) => id !== t.id),
                                    )
                                  }
                                }}
                                className="mt-0.5 h-4 w-4 rounded border-white/20 bg-black/40 text-emerald-500 focus:ring-0 cursor-pointer"
                              />
                              <div className="space-y-1 flex-1">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-xs text-sand-50">{t.name}</span>
                                  <div className="flex items-center gap-1">
                                    <span
                                      className="h-3 w-3 rounded-full"
                                      style={{ backgroundColor: t.primary_color }}
                                    />
                                    {t.accent_color && (
                                      <span
                                        className="h-3 w-3 rounded-full"
                                        style={{ backgroundColor: t.accent_color }}
                                      />
                                    )}
                                  </div>
                                </div>
                                {t.description && (
                                  <p className="text-[11px] text-sand-200/50 line-clamp-1">
                                    {t.description}
                                  </p>
                                )}
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="p-12 text-center text-sand-200/40 space-y-2">
                      <Building2 size={32} className="mx-auto text-sand-200/20" />
                      <p className="text-sm">Selecciona una empresa del listado de la izquierda para gestionar sus plantillas permitidas.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= PESTAÑA 3: DISEÑADOR IA CON GEMINI ================= */}
            {activeTab === 'ai' && (
              <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
                {/* Tarjeta de Encabezado IA */}
                <div className="rounded-3xl border border-purple-500/30 bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-black/50 p-6 backdrop-blur-xl shadow-lift space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-500/20 border border-purple-500/30 text-purple-300">
                      <Wand2 size={16} />
                    </span>
                    <h2 className="font-display text-xl font-bold text-sand-50">
                      Diseñador Visual Inteligente
                    </h2>
                    <Badge tone="purple">Gemini Imagen</Badge>
                  </div>
                  <p className="text-xs text-sand-200/70 leading-relaxed max-w-2xl">
                    Describe la idea de arte que imaginas para el logo o banner de tus clientes. La IA generará la imagen en alta definición. Si te gusta, pulsa &quot;Usar en plantilla&quot; para guardarla en Supabase Storage y abrir el creador de plantillas listo para guardar.
                  </p>

                  <div className="flex items-center gap-2 pt-2">
                    <span className="text-[10px] text-sand-200/50 uppercase font-mono">Proporción:</span>
                    <button
                      type="button"
                      onClick={() => setAiAspectRatio('1:1')}
                      className={`px-3 py-1 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer ${
                        aiAspectRatio === '1:1'
                          ? 'bg-purple-500 text-white shadow-sm'
                          : 'bg-white/5 text-sand-200/60 hover:text-white'
                      }`}
                    >
                      1:1 (Logo / Cuadrado)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiAspectRatio('16:9')}
                      className={`px-3 py-1 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer ${
                        aiAspectRatio === '16:9'
                          ? 'bg-purple-500 text-white shadow-sm'
                          : 'bg-white/5 text-sand-200/60 hover:text-white'
                      }`}
                    >
                      16:9 (Banner Panorámico)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiAspectRatio('4:3')}
                      className={`px-3 py-1 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer ${
                        aiAspectRatio === '4:3'
                          ? 'bg-purple-500 text-white shadow-sm'
                          : 'bg-white/5 text-sand-200/60 hover:text-white'
                      }`}
                    >
                      4:3 (Tarjeta / Mockup)
                    </button>
                  </div>
                </div>

                {/* Área de Chat */}
                <div className="rounded-3xl border border-white/10 bg-black/40 p-4 sm:p-6 backdrop-blur-xl min-h-[450px] max-h-[650px] overflow-y-auto space-y-4">
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      } space-y-2`}
                    >
                      <div
                        className={`max-w-xl rounded-3xl p-4 text-xs sm:text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-emerald-600 text-white font-medium rounded-tr-sm shadow-md'
                            : 'bg-white/[0.05] border border-white/10 text-sand-100 rounded-tl-sm'
                        }`}
                      >
                        {msg.content && <p>{msg.content}</p>}

                        {msg.isGenerating && (
                          <div className="flex items-center gap-2.5 py-1 text-purple-300">
                            <Loader2 size={16} className="animate-spin" />
                            <span>Generando imagen con Gemini Imagen…</span>
                          </div>
                        )}

                        {msg.error && (
                          <div className="text-rose-300 bg-rose-950/40 p-3 rounded-2xl border border-rose-500/30 space-y-1">
                            <span className="font-bold block">Error al generar imagen:</span>
                            <p className="text-xs">{msg.error}</p>
                          </div>
                        )}

                        {/* Análisis de Imagen de Referencia (5.1) */}
                        {msg.referenceAnalysis && (
                          <div className="mt-3.5 space-y-4 pt-3 border-t border-white/10">
                            {/* Paleta de Colores */}
                            <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/60 font-mono">
                                  🎨 Paleta de Colores Dominantes
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormValues((x) => ({
                                      ...x,
                                      primary_color: msg.referenceAnalysis!.palette.primary,
                                      secondary_color: msg.referenceAnalysis!.palette.secondary,
                                      accent_color: msg.referenceAnalysis!.palette.accent,
                                    }))
                                    toast('Paleta de colores aplicada al formulario')
                                  }}
                                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
                                >
                                  Aplicar colores
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                                  <span
                                    className="h-4 w-4 rounded-full ring-1 ring-white/30"
                                    style={{ backgroundColor: msg.referenceAnalysis.palette.primary }}
                                  />
                                  <div className="text-[10px]">
                                    <span className="text-sand-200/50 block">Primario</span>
                                    <span className="font-mono font-bold text-sand-100">{msg.referenceAnalysis.palette.primary}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                                  <span
                                    className="h-4 w-4 rounded-full ring-1 ring-white/30"
                                    style={{ backgroundColor: msg.referenceAnalysis.palette.secondary }}
                                  />
                                  <div className="text-[10px]">
                                    <span className="text-sand-200/50 block">Secundario</span>
                                    <span className="font-mono font-bold text-sand-100">{msg.referenceAnalysis.palette.secondary}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                                  <span
                                    className="h-4 w-4 rounded-full ring-1 ring-white/30"
                                    style={{ backgroundColor: msg.referenceAnalysis.palette.accent }}
                                  />
                                  <div className="text-[10px]">
                                    <span className="text-sand-200/50 block">Acento</span>
                                    <span className="font-mono font-bold text-sand-100">{msg.referenceAnalysis.palette.accent}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Tipografía Google Fonts */}
                            <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/60 font-mono">
                                  ✍️ Tipografía Google Fonts
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormValues((x) => ({
                                      ...x,
                                      font_family: msg.referenceAnalysis!.typography.fontFamily,
                                    }))
                                    toast(`Tipografía "${msg.referenceAnalysis!.typography.fontFamily}" aplicada`)
                                  }}
                                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
                                >
                                  Aplicar fuente
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-sm text-sand-50">
                                  {msg.referenceAnalysis.typography.fontFamily}
                                </span>
                                <span className="text-xs text-sand-200/60 font-medium">
                                  {msg.referenceAnalysis.typography.styleDescription}
                                </span>
                              </div>
                            </div>

                            {/* Logo Generado Inspirado */}
                            {msg.referenceAnalysis.logo && (
                              <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300 font-mono block">
                                  👑 Logo Inspirado (1:1)
                                </span>
                                <div className="rounded-xl overflow-hidden border border-white/10 bg-black/60 max-w-xs mx-auto">
                                  <img
                                    src={msg.referenceAnalysis.logo.imageUrl}
                                    alt="Logo inspirado"
                                    className="w-full aspect-square object-contain"
                                  />
                                </div>
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={savingAssetBusy}
                                    onClick={() =>
                                      handleUseAiImageInTemplate(
                                        {
                                          id: msg.id,
                                          role: 'assistant',
                                          imageData: msg.referenceAnalysis!.logo!,
                                        },
                                        'logo',
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition cursor-pointer"
                                  >
                                    Usar como Logo
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Banner Generado Inspirado */}
                            {msg.referenceAnalysis.banner && (
                              <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 font-mono block">
                                  🖼️ Banner Inspirado (16:9)
                                </span>
                                <div className="rounded-xl overflow-hidden border border-white/10 bg-black/60">
                                  <img
                                    src={msg.referenceAnalysis.banner.imageUrl}
                                    alt="Banner inspirado"
                                    className="w-full aspect-[16/9] object-cover"
                                  />
                                </div>
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={savingAssetBusy}
                                    onClick={() =>
                                      handleUseAiImageInTemplate(
                                        {
                                          id: msg.id,
                                          role: 'assistant',
                                          imageData: msg.referenceAnalysis!.banner!,
                                        },
                                        'banner',
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer"
                                  >
                                    Usar como Banner
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Botón de Aplicar Todo */}
                            <button
                              type="button"
                              disabled={savingAssetBusy}
                              onClick={() => handleUseCompleteExtractedTemplate(msg.referenceAnalysis!)}
                              className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 text-white text-xs font-bold shadow-lift hover:brightness-110 active:scale-98 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles size={14} />
                              <span>Crear plantilla con todos estos elementos</span>
                            </button>
                          </div>
                        )}

                        {/* Imagen Generada con Botones de Acción */}
                        {msg.imageData && (
                          <div className="mt-3 space-y-3">
                            <div className="relative rounded-2xl overflow-hidden border border-white/20 bg-black/60 shadow-lift group">
                              <img
                                src={msg.imageData.imageUrl}
                                alt="Generación IA"
                                className="w-full max-h-96 object-contain mx-auto"
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleSendAiPrompt(msg.imageData?.prompt)}
                                disabled={aiGenerating}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-sand-100 text-xs font-bold transition cursor-pointer"
                              >
                                <RotateCcw size={13} />
                                <span>Regenerar</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDiscardAiImage(msg.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold transition cursor-pointer"
                              >
                                <Trash2 size={13} />
                                <span>Descartar</span>
                              </button>

                              <div className="ml-auto flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingAssetBusy}
                                  onClick={() => handleUseAiImageInTemplate(msg, 'logo')}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition cursor-pointer shadow-sm"
                                >
                                  <Sparkles size={13} />
                                  <span>Usar como Logo</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={savingAssetBusy}
                                  onClick={() => handleUseAiImageInTemplate(msg, 'banner')}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer shadow-sm"
                                >
                                  <ImageIcon size={13} />
                                  <span>Usar como Banner</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={chatBottomRef} />
                </div>

                {/* Input de Prompt y Subida de Referencia (5.1) */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleSendAiPrompt()
                  }}
                  className="relative flex items-center gap-2"
                >
                  <input
                    ref={refImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        handleUploadReferenceImage(f)
                        e.target.value = ''
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={aiGenerating}
                    onClick={() => refImageInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3.5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-sand-100 text-xs font-bold transition active:scale-95 disabled:opacity-40 border border-white/10 cursor-pointer shrink-0"
                    title="Subir imagen de referencia (moodboard, diseño o foto)"
                  >
                    <Upload size={15} className="text-purple-300" />
                    <span className="hidden sm:inline">Subir referencia</span>
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder="Ej: Logo dorado en relieve con corona y perfume de nicho elegante…"
                      disabled={aiGenerating}
                      className="w-full rounded-2xl border border-purple-500/40 bg-black/60 pl-5 pr-12 py-3.5 text-sm text-sand-50 placeholder:text-sand-200/40 outline-none focus:border-purple-400 backdrop-blur-xl shadow-inner"
                    />
                    <button
                      type="submit"
                      disabled={aiGenerating || !promptInput.trim()}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white p-2.5 transition active:scale-95 disabled:opacity-40 cursor-pointer"
                      title="Enviar prompt"
                    >
                      <Send size={16} />
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL CREAR / EDITAR PLANTILLA */}
      {modalFormOpen && (
        <Modal
          title={editingTemplate ? `Editar: ${editingTemplate.name}` : 'Crear Nueva Plantilla Visual'}
          onClose={() => setModalFormOpen(false)}
        >
          <form onSubmit={handleSaveTemplate} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-sand-200 mb-1">Nombre de la Plantilla *</label>
              <input
                type="text"
                required
                value={formValues.name}
                onChange={(e) => setFormValues({ ...formValues, name: e.target.value })}
                placeholder="Ej. Esmeralda Imperial, Noir Platino, etc."
                className="field"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-sand-200 mb-1">Descripción</label>
              <textarea
                rows={2}
                value={formValues.description}
                onChange={(e) => setFormValues({ ...formValues, description: e.target.value })}
                placeholder="Concepto estético, a qué tipo de cliente se dirige…"
                className="field resize-none"
              />
            </div>

            {/* Selectores de Color */}
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-black/40 border border-white/10">
              <div>
                <label className="block text-[11px] font-bold text-sand-200 mb-1">Color Primario *</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formValues.primary_color}
                    onChange={(e) => setFormValues({ ...formValues, primary_color: e.target.value })}
                    className="h-8 w-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <span className="font-mono text-xs text-sand-200">{formValues.primary_color}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-sand-200 mb-1">Color Secundario</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formValues.secondary_color || '#1b5e20'}
                    onChange={(e) => setFormValues({ ...formValues, secondary_color: e.target.value })}
                    className="h-8 w-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <span className="font-mono text-xs text-sand-200">{formValues.secondary_color}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-sand-200 mb-1">Color Acento</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formValues.accent_color || '#d4af37'}
                    onChange={(e) => setFormValues({ ...formValues, accent_color: e.target.value })}
                    className="h-8 w-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <span className="font-mono text-xs text-sand-200">{formValues.accent_color}</span>
                </div>
              </div>
            </div>

            {/* Tipografía */}
            <div>
              <label className="block text-xs font-bold text-sand-200 mb-1">Familia Tipográfica</label>
              <select
                value={formValues.font_family}
                onChange={(e) => setFormValues({ ...formValues, font_family: e.target.value })}
                className="field"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f} className="bg-stone-900 text-white">
                    {f}
                  </option>
                ))}
              </select>
            </div>

            {/* URLs de Imágenes / Assets */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-sand-200 mb-1">URL de Logo</label>
                <input
                  type="text"
                  value={formValues.logo_url}
                  onChange={(e) => setFormValues({ ...formValues, logo_url: e.target.value })}
                  placeholder="https://.../logo.png"
                  className="field text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-sand-200 mb-1">URL de Banner</label>
                <input
                  type="text"
                  value={formValues.banner_url}
                  onChange={(e) => setFormValues({ ...formValues, banner_url: e.target.value })}
                  placeholder="https://.../banner.jpg"
                  className="field text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-sand-200 mb-1">URL de Vista Previa (Opcional)</label>
              <input
                type="text"
                value={formValues.preview_url}
                onChange={(e) => setFormValues({ ...formValues, preview_url: e.target.value })}
                placeholder="https://.../preview.jpg"
                className="field text-xs"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="is_active_chk"
                checked={formValues.is_active}
                onChange={(e) => setFormValues({ ...formValues, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-white/20 bg-black/40 text-emerald-500 focus:ring-0 cursor-pointer"
              />
              <label htmlFor="is_active_chk" className="text-xs text-sand-200 cursor-pointer font-bold">
                Plantilla activa y disponible para asignar
              </label>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setModalFormOpen(false)}
                className="btn border border-white/10 bg-white/5 py-2 px-4 text-xs font-bold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={formBusy}
                className="btn-primary py-2 px-5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {formBusy ? 'Guardando…' : 'Guardar Plantilla'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL ASIGNAR EMPRESAS A UNA PLANTILLA */}
      {assignModalOpen && targetTemplateForAssign && (
        <Modal
          title={`Asignar "${targetTemplateForAssign.name}" a Empresas`}
          onClose={() => setAssignModalOpen(false)}
        >
          <form onSubmit={handleSaveTemplateAssignments} className="space-y-4">
            <p className="text-xs text-sand-200/70">
              Selecciona las empresas que tendrán acceso a esta plantilla en su panel de Apariencia:
            </p>

            <div className="max-h-72 overflow-y-auto space-y-1.5 border border-white/10 rounded-2xl p-2 bg-black/40">
              {companies.map((c) => {
                const checked = selectedCompanyIdsForTemplate.includes(c.id)
                return (
                  <label
                    key={c.id}
                    className={`flex items-center justify-between p-2.5 rounded-xl border transition cursor-pointer select-none ${
                      checked
                        ? 'border-emerald-500/40 bg-emerald-950/20'
                        : 'border-white/5 bg-white/[0.02] hover:bg-white/5'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-xs text-sand-50 block">{c.name}</span>
                      <span className="text-[10px] text-sand-200/50 font-mono">{c.slug}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedCompanyIdsForTemplate((prev) => [...prev, c.id])
                        } else {
                          setSelectedCompanyIdsForTemplate((prev) =>
                            prev.filter((id) => id !== c.id),
                          )
                        }
                      }}
                      className="h-4 w-4 rounded border-white/20 bg-black/40 text-emerald-500 focus:ring-0 cursor-pointer"
                    />
                  </label>
                )
              })}
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="btn border border-white/10 bg-white/5 py-2 px-4 text-xs font-bold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={assignBusy}
                className="btn-primary py-2 px-5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {assignBusy ? 'Guardando…' : 'Confirmar Asignaciones'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
