'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdmin } from '@/components/admin/AdminContext'
import { Field, LiquidCard, Loading, PageTitle } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { waNumber } from '@/lib/format'
import {
  Crown,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Facebook,
  FileSpreadsheet,
  Globe,
  Instagram,
  Key,
  Layers,
  Lock,
  Moon,
  Palette,
  RotateCcw,
  Save,
  ShieldAlert,
  Sun,
  Trash2,
  Truck,
  UploadCloud,
  User,
  X,
  Sparkles,
  CreditCard,
  Plus,
  Landmark,
} from 'lucide-react'
import type { BankAccount } from '@/lib/types'
import { compressImageWithStats } from '@/lib/image'
import { PlanUpgradeModal } from '@/components/admin/PlanUpgradeModal'
import { saveWholesaleSettingsAction, getWholesaleSettingsAction } from '@/actions/wholesale'
import {
  saveSettingsAction,
  updateCompanySettingsAction,
  updateUserProfileSettingsAction,
  getUserDangerPinStatusAction,
  saveUserDangerPinAction,
  resetSalesAndHistoryAction,
} from '@/actions/settings'

export default function ConfiguracionPage() {
  const { company, companyId, profile, supabase, toast, reloadCompany, planId, isSuperAdmin } = useAdmin()

  // Determinar si la empresa actual está en el Plan Free
  const currentPlan = (company?.plan_id || planId || 'free').toLowerCase()
  const isFreePlan = !isSuperAdmin && (currentPlan === 'free' || currentPlan === 'basic')

  // Control de Pestañas
  const [activeTab, setActiveTab] = useState<'perfil' | 'empresa' | 'apariencia' | 'tienda' | 'envios' | 'mayoristas' | 'seguridad'>('perfil')
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)

  // En cuenta Free, solo se bloquea 'mayoristas' B2B (tienda, perfil, empresa, envíos, apariencia y seguridad están disponibles)
  useEffect(() => {
    if (isFreePlan && activeTab === 'mayoristas') {
      setActiveTab('perfil')
    }
  }, [isFreePlan, activeTab])

  // Estado 1: Mi Perfil
  const [fullName, setFullName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)

  // Estado 2: Datos de Empresa
  const [compName, setCompName] = useState('')
  const [compLegalName, setCompLegalName] = useState('')
  const [compRnc, setCompRnc] = useState('')
  const [compPhone, setCompPhone] = useState('')
  const [compEmail, setCompEmail] = useState('')
  const [compAddress, setCompAddress] = useState('')
  const [compTax, setCompTax] = useState('18')
  const [compCurrency, setCompCurrency] = useState('DOP')
  const [savingCompany, setSavingCompany] = useState(false)

  // Estado 3: Apariencia
  const [theme, setTheme] = useState<'dark' | 'light' | 'system'>('dark')

  // Estado 4: Tienda Online & Redes Sociales
  const [storeName, setStoreName] = useState('')
  const [storeLogoUrl, setStoreLogoUrl] = useState('')
  const [storeSlogan, setStoreSlogan] = useState('')
  const [storeWa, setStoreWa] = useState('')
  const [storeInstagram, setStoreInstagram] = useState('')
  const [storeTiktok, setStoreTiktok] = useState('')
  const [storeFacebook, setStoreFacebook] = useState('')
  const [savingStore, setSavingStore] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)

  // Estado Cuentas Bancarias
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])

  function handleAddBankAccount() {
    setBankAccounts((prev) => [
      ...prev,
      {
        id: `bank-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        bank: '',
        type: 'Cta. Ahorros',
        account: '',
        holder: fullName || compName || '',
        cedula: compRnc || '',
      },
    ])
  }

  function handleUpdateBankAccount(idx: number, field: keyof BankAccount, value: string) {
    setBankAccounts((prev) => {
      const next = [...prev]
      next[idx] = { ...next[idx], [field]: value }
      return next
    })
  }

  function handleRemoveBankAccount(idx: number) {
    setBankAccounts((prev) => prev.filter((_, i) => i !== idx))
  }

  // Estado 5: Envíos (Solo Delivery y Otra Ciudad)
  const [feeDelivery, setFeeDelivery] = useState('150')
  const [feeOtherCity, setFeeOtherCity] = useState('300')
  const [savingShipping, setSavingShipping] = useState(false)

  // Estado Mayoristas & B2B
  const [wholesaleMinUnits, setWholesaleMinUnits] = useState('3')
  const [wholesaleMinAmount, setWholesaleMinAmount] = useState('0')
  const [wholesaleEnabled, setWholesaleEnabled] = useState(true)
  const [savingWholesale, setSavingWholesale] = useState(false)

  // Estado 6: Seguridad & Zona de Peligro
  const [hasCustomDangerPin, setHasCustomDangerPin] = useState(false)
  const [newDangerPin, setNewDangerPin] = useState('')
  const [authForDangerPin, setAuthForDangerPin] = useState('')
  const [savingPin, setSavingPin] = useState(false)

  // Modal para Borrar Todo
  const [showResetModal, setShowResetModal] = useState(false)
  const [resetAuthKey, setResetAuthKey] = useState('')
  const [resettingHistory, setResettingHistory] = useState(false)

  // Carga de configuración de settings y estado del PIN
  const settingsData = useLoad(async () => {
    const [settRes, pinRes] = await Promise.all([
      rows<{ key: string; value: unknown }>(supabase.from('settings').select('key,value')),
      getUserDangerPinStatusAction(),
    ])
    return {
      settings: settRes,
      pinStatus: pinRes,
    }
  }, [supabase])

  // Cargar tema desde localStorage
  useEffect(() => {
    try {
      const savedTheme = (localStorage.getItem('infinite_admin_theme') as any) || 'dark'
      setTheme(savedTheme)
    } catch {}
  }, [])

  // Inicializar campos de Perfil y Empresa
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '')
      setUserEmail(profile.email || '')
    }
    if (company) {
      setCompName(company.name || '')
      setCompLegalName(company.legal_name || '')
      setCompRnc(company.rnc || '')
      setCompPhone(company.phone || '')
      setCompEmail(company.email || '')
      setCompAddress(company.address || '')
      setCompTax(String(company.tax_percentage ?? 18))
      setCompCurrency(company.currency || 'DOP')

      const compSett = (company.settings as Record<string, any>) || {}
      setStoreName(compSett.business_name || company.name || '')
      setStoreLogoUrl(compSett.logo_url || company.logo_url || '')
      setStoreSlogan(compSett.catalog_slogan || '')
      setStoreWa(compSett.whatsapp_number || company.phone || '')
      setStoreInstagram(compSett.instagram_url || '')
      setStoreTiktok(compSett.tiktok_url || '')
      setStoreFacebook(compSett.facebook_url || '')
      setFeeDelivery(compSett.shipping_fee_delivery !== undefined ? String(compSett.shipping_fee_delivery) : '150')
      setFeeOtherCity(compSett.shipping_fee_other_city !== undefined ? String(compSett.shipping_fee_other_city) : '300')
      setBankAccounts(Array.isArray(compSett.bank_accounts) ? compSett.bank_accounts : [])
    }
  }, [profile, company])

  // Sincronizar datos de settings de la tienda
  useEffect(() => {
    if (!settingsData.data?.settings) return
    const map = new Map(settingsData.data.settings.map((r) => [r.key, r.value]))
    const isMaster = !company || company.id === 'c0000000-0000-0000-0000-000000000001'

    if (isMaster) {
      setStoreName(String(map.get('business_name') ?? 'Infinite Smells'))
      setStoreLogoUrl(String(map.get('logo_url') ?? ''))
      setStoreSlogan(String(map.get('catalog_slogan') ?? 'Fragancias exclusivas 100% originales'))
      setStoreWa(String(map.get('whatsapp_number') ?? '18092498196'))
      setStoreInstagram(String(map.get('instagram_url') ?? 'https://www.instagram.com/infinitesmells_jc'))
      setStoreTiktok(String(map.get('tiktok_url') ?? 'https://www.tiktok.com/@infinite.smells'))
      setStoreFacebook(String(map.get('facebook_url') ?? 'https://www.facebook.com/share/1d2icEcQhn/'))

      const baseFee = String(map.get('shipping_fee') ?? '150')
      setFeeDelivery(String(map.get('shipping_fee_delivery') ?? baseFee))
      setFeeOtherCity(String(map.get('shipping_fee_other_city') ?? map.get('shipping_fee_otra_ciudad') ?? '300'))

      const rawBanks = map.get('bank_accounts')
      if (Array.isArray(rawBanks) && rawBanks.length > 0) {
        setBankAccounts(rawBanks)
      }
    }

    setWholesaleMinUnits(String(map.get('wholesale_min_units') ?? '3'))
    setWholesaleMinAmount(String(map.get('wholesale_min_amount') ?? '0'))
    setWholesaleEnabled(map.get('wholesale_enabled') !== false)

    if (settingsData.data.pinStatus) {
      setHasCustomDangerPin(Boolean(settingsData.data.pinStatus.hasCustomPin))
    }
  }, [settingsData.data, company])

  // Acción 1: Guardar Perfil de Usuario
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    if (!fullName.trim()) return toast('El nombre no puede estar vacío', 'err')

    setSavingProfile(true)
    try {
      const res = await updateUserProfileSettingsAction({
        fullName: fullName.trim(),
        currentPassword: currentPassword.trim() || undefined,
        newPassword: newPassword.trim() || undefined,
      })

      if (!res.success) {
        return toast(res.error || 'Error al actualizar perfil', 'err')
      }

      toast('Perfil actualizado correctamente')
      setCurrentPassword('')
      setNewPassword('')
      setShowPass(false)
    } catch (e: any) {
      toast(e?.message || 'Error al guardar perfil', 'err')
    } finally {
      setSavingProfile(false)
    }
  }

  // Acción 2: Guardar Datos de la Empresa
  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault()
    if (!compName.trim()) return toast('El nombre de la empresa es obligatorio', 'err')

    setSavingCompany(true)
    try {
      const res = await updateCompanySettingsAction({
        companyId: company?.id || companyId,
        name: compName.trim(),
        legalName: compLegalName.trim() || undefined,
        rnc: compRnc.trim() || undefined,
        phone: compPhone.trim() || undefined,
        email: compEmail.trim() || undefined,
        address: compAddress.trim() || undefined,
        currency: compCurrency.trim() || 'DOP',
        taxPercentage: Number(compTax) || 18,
      })

      if (!res.success) {
        return toast(res.error || 'Error al actualizar empresa', 'err')
      }

      toast('Datos corporativos y fiscales actualizados')
      reloadCompany()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar datos de la empresa', 'err')
    } finally {
      setSavingCompany(false)
    }
  }

  // Acción 3: Cambiar Tema Visual (Modo Claro / Modo Oscuro)
  function handleSelectTheme(newTheme: 'dark' | 'light' | 'system') {
    setTheme(newTheme)
    try {
      localStorage.setItem('infinite_admin_theme', newTheme)

      let isLight = false
      if (newTheme === 'light') {
        isLight = true
      } else if (newTheme === 'dark') {
        isLight = false
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
        isLight = !prefersDark
      }

      if (isLight) {
        document.documentElement.classList.add('admin-light')
        document.documentElement.classList.remove('dark')
        document.documentElement.setAttribute('data-admin-theme', 'light')
        localStorage.setItem('infinite_theme', 'light')
      } else {
        document.documentElement.classList.remove('admin-light')
        document.documentElement.classList.add('dark')
        document.documentElement.setAttribute('data-admin-theme', 'dark')
        localStorage.setItem('infinite_theme', 'dark')
      }

      window.dispatchEvent(new CustomEvent('infinite_theme_change', { detail: newTheme }))
      toast(`Tema visual cambiado a: ${newTheme === 'dark' ? 'Modo Oscuro' : newTheme === 'light' ? 'Modo Claro' : 'Automático'}`)
    } catch (e) {
      console.warn('Error guardando tema:', e)
    }
  }

  // Subida Directa de Logo desde el Dispositivo
  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      return toast('Por favor selecciona una imagen válida (PNG, JPG o WEBP)', 'err')
    }
    if (file.size > 5 * 1024 * 1024) {
      return toast('La imagen del logo no debe superar los 5MB', 'err')
    }

    setUploadingLogo(true)
    try {
      const res = await compressImageWithStats(file, { maxWidth: 800, maxHeight: 800, quality: 0.85 })
      const compressedFile = res.file

      const reader = new FileReader()
      reader.onload = async (ev) => {
        const base64Data = ev.target?.result as string
        setStoreLogoUrl(base64Data)

        // Intentar guardar en Supabase Storage
        try {
          const ext = compressedFile.name.split('.').pop() || 'webp'
          const targetCompId = company?.id || companyId || 'default'
          const fileName = `logo-${targetCompId}-${Date.now()}.${ext}`
          const { data: upData, error: upErr } = await supabase.storage
            .from('product-images')
            .upload(`branding/${fileName}`, compressedFile, { upsert: true, contentType: compressedFile.type })

          if (!upErr && upData) {
            const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(upData.path)
            if (pubData?.publicUrl) {
              setStoreLogoUrl(pubData.publicUrl)
            }
          }
        } catch (stEx) {
          console.warn('Subida a storage falló, usando base64 persistente:', stEx)
        }

        if (res.savedPercent > 5) {
          const origFormatted = res.originalSize > 1024 * 1024
            ? `${(res.originalSize / (1024 * 1024)).toFixed(1)}MB`
            : `${Math.round(res.originalSize / 1024)}KB`
          const compKb = `${Math.round(res.compressedSize / 1024)}KB`
          toast(`Logo compactado (${origFormatted} a ${compKb}, -${res.savedPercent}%). Presiona "Guardar Cambios" para confirmar.`)
        } else {
          toast('¡Logo cargado! Presiona "Guardar Cambios" para confirmar.')
        }
      }
      reader.readAsDataURL(compressedFile)
    } catch (err: any) {
      toast(err?.message || 'Error al procesar imagen', 'err')
    } finally {
      setUploadingLogo(false)
    }
  }

  // Acción 4: Guardar Ajustes de Tienda Online, Redes y Cuentas Bancarias
  async function handleSaveStoreSettings(e: React.FormEvent) {
    e.preventDefault()
    setSavingStore(true)
    try {
      const formattedWa = storeWa.trim() ? waNumber(storeWa) : ''
      const res = await saveSettingsAction({
        companyId: company?.id || companyId,
        businessName: storeName.trim() || 'Infinite Smells',
        logoUrl: storeLogoUrl.trim() || undefined,
        slogan: storeSlogan.trim() || undefined,
        whatsappNumber: formattedWa,
        instagramUrl: storeInstagram.trim() || undefined,
        tiktokUrl: storeTiktok.trim() || undefined,
        facebookUrl: storeFacebook.trim() || undefined,
        shippingFeeDelivery: Number(feeDelivery) || 0,
        shippingFeeOtherCity: Number(feeOtherCity) || 0,
        bankAccounts: bankAccounts,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar tienda', 'err')
      }

      toast('Identidad de la tienda, redes y cuentas bancarias guardadas con éxito')
      reloadCompany()
      settingsData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar tienda', 'err')
    } finally {
      setSavingStore(false)
    }
  }

  // Acción Mayoristas: Guardar Condiciones de Venta al por Mayor
  async function handleSaveWholesale(e: React.FormEvent) {
    e.preventDefault()
    setSavingWholesale(true)
    try {
      const res = await saveWholesaleSettingsAction({
        minUnits: Number(wholesaleMinUnits) || 3,
        minAmount: Number(wholesaleMinAmount) || 0,
        enabled: wholesaleEnabled,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar condiciones mayoristas', 'err')
      }

      toast('Condiciones de venta al por mayor guardadas exitosamente')
      settingsData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar ajustes', 'err')
    } finally {
      setSavingWholesale(false)
    }
  }

  // Acción 5: Guardar Tarifas de Envío (Sin SFM)
  async function handleSaveShipping(e: React.FormEvent) {
    e.preventDefault()
    setSavingShipping(true)
    try {
      const res = await saveSettingsAction({
        companyId: company?.id || companyId,
        businessName: storeName.trim() || 'Infinite Smells',
        logoUrl: storeLogoUrl.trim() || undefined,
        slogan: storeSlogan.trim() || undefined,
        whatsappNumber: storeWa.trim() || '18092498196',
        instagramUrl: storeInstagram.trim() || undefined,
        tiktokUrl: storeTiktok.trim() || undefined,
        facebookUrl: storeFacebook.trim() || undefined,
        shippingFeeDelivery: Number(feeDelivery) || 0,
        shippingFeeOtherCity: Number(feeOtherCity) || 0,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar tarifas', 'err')
      }

      toast('Tarifas de envío guardadas exitosamente')
      settingsData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar tarifas', 'err')
    } finally {
      setSavingShipping(false)
    }
  }

  // Acción 6: Asignar / Personalizar Clave de Peligro del Usuario
  async function handleSaveDangerPin(e: React.FormEvent) {
    e.preventDefault()
    if (!newDangerPin.trim() || newDangerPin.trim().length < 4) {
      return toast('La clave de autorización debe tener al menos 4 caracteres', 'err')
    }
    if (!authForDangerPin.trim()) {
      return toast('Ingresa tu contraseña actual de acceso o clave maestra para confirmar', 'err')
    }

    setSavingPin(true)
    try {
      const res = await saveUserDangerPinAction({
        newPin: newDangerPin.trim(),
        authorizationPass: authForDangerPin.trim(),
      })

      if (!res.success) {
        return toast(res.error || 'No se pudo guardar la clave', 'err')
      }

      toast('¡Clave de autorización personalizada guardada con éxito para tu usuario!')
      setHasCustomDangerPin(true)
      setNewDangerPin('')
      setAuthForDangerPin('')
      settingsData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar clave de autorización', 'err')
    } finally {
      setSavingPin(false)
    }
  }

  // Acción 7: Ejecutar Borrado Total en Zona de Peligro
  async function handleExecuteResetHistory() {
    if (!resetAuthKey.trim()) {
      return toast('Debes ingresar tu contraseña de autorización para continuar', 'err')
    }

    setResettingHistory(true)
    try {
      const res = await resetSalesAndHistoryAction(resetAuthKey.trim())
      if (!res.success) {
        throw new Error(res.error || 'Acción rechazada por el servidor')
      }

      toast(res.message || 'Historial de ventas, pedidos y movimientos de caja reseteado exitosamente')
      setShowResetModal(false)
      setResetAuthKey('')
      settingsData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al resetear historial', 'err')
    } finally {
      setResettingHistory(false)
    }
  }

  return (
    <div className="space-y-6 pb-20 animate-fade-in">
      {/* CABECERA PRINCIPAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Building2 size={14} /> Panel Integral de Configuración
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Configuración del Sistema
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            {isFreePlan
              ? 'Gestiona tu perfil personal, apariencia visual y seguridad de acceso.'
              : 'Gestiona tu perfil, datos fiscales de la empresa, apariencia, tienda online y seguridad.'}
          </p>
        </div>

        {(() => {
          const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
          const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
          return (
            <Link
              href={catalogPath}
              target="_blank"
              className="flex items-center gap-2 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 px-4 py-2.5 text-xs font-bold text-sand-100 transition shadow-sm active:scale-95 shrink-0"
            >
              <Globe size={15} className="text-emerald-400" />
              <span>Ver Catálogo Online</span>
            </Link>
          )
        })()}
      </div>

      {/* BARRA DE NAVEGACIÓN POR PESTAÑAS */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 pb-3 no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('perfil')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'perfil'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <User size={14} />
          <span>Mi Perfil</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('empresa')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'empresa'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <Building2 size={14} />
          <span>Empresa & Fiscal</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('apariencia')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'apariencia'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <Palette size={14} />
          <span>Apariencia (Claro / Oscuro)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tienda')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'tienda'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <Globe size={14} />
          <span>Editar Página & Redes</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('envios')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'envios'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <Truck size={14} />
          <span>Tarifas de Envíos</span>
        </button>

        {!isFreePlan && (
          <button
            type="button"
            onClick={() => setActiveTab('mayoristas')}
            className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'mayoristas'
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
            }`}
          >
            <Crown size={14} />
            <span>Ventas al por Mayor (B2B)</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('seguridad')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === 'seguridad'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <ShieldAlert size={14} />
          <span>Seguridad & Peligro</span>
        </button>

        {isFreePlan && (
          <button
            type="button"
            onClick={() => setShowUpgradeModal(true)}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 hover:bg-amber-500/20 transition whitespace-nowrap cursor-pointer"
          >
            <Sparkles size={12} className="text-amber-400" />
            <span>Desbloquear Empresa & Tienda Pro</span>
          </button>
        )}
      </div>

      {settingsData.loading && !settingsData.data ? (
        <Loading error={settingsData.error} />
      ) : (
        <div className="space-y-6">
          {/* ================= PESTAÑA 1: MI PERFIL (DATOS DEL USUARIO) ================= */}
          {activeTab === 'perfil' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              {/* Tarjeta Resumen del Usuario */}
              <div className="flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-600 to-army-800 text-lg font-bold text-white shadow-lift ring-2 ring-emerald-400/30">
                  {fullName ? fullName.slice(0, 2).toUpperCase() : 'US'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-sand-50">{fullName || 'Usuario'}</h2>
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300 uppercase">
                      {profile?.role || 'Personal'}
                    </span>
                  </div>
                  <p className="text-xs text-sand-200/60 mt-0.5">{userEmail}</p>
                </div>
              </div>

              {/* Formulario de Perfil */}
              <LiquidCard>
                <form onSubmit={handleSaveProfile} className="space-y-5">
                  <div className="border-b border-white/10 pb-3">
                    <h3 className="font-display text-base font-bold text-sand-50">Información Personal</h3>
                    <p className="text-xs text-sand-200/60">Actualiza tus datos de identificación y acceso.</p>
                  </div>

                  <Field label="Nombre Completo">
                    <input
                      className="field"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Tu nombre y apellido"
                      required
                    />
                  </Field>

                  <Field label="Correo Electrónico de Acceso" hint="Vinculado a tu sesión principal">
                    <input className="field opacity-75 cursor-not-allowed bg-black/[0.04] dark:bg-black/40 text-sand-100" value={userEmail} disabled />
                  </Field>

                  {/* Sección Cambio de Contraseña */}
                  <div className="config-subcard rounded-2xl border border-black/10 bg-black/[0.03] dark:border-white/10 dark:bg-black/30 p-4 space-y-4 shadow-sm dark:shadow-none">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-sand-100 flex items-center gap-1.5">
                          <Key size={14} className="text-emerald-400" /> Cambio de Contraseña de Inicio de Sesión
                        </h4>
                        <p className="text-[11px] text-sand-200/50 mt-0.5">
                          Deja estos campos en blanco si no deseas cambiar tu contraseña actual.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="text-xs text-sand-200/60 hover:text-sand-100 flex items-center gap-1"
                      >
                        {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                        <span>{showPass ? 'Ocultar' : 'Ver'}</span>
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Contraseña Actual" hint="Requerida para confirmar">
                        <input
                          type={showPass ? 'text' : 'password'}
                          className="field"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Tu clave actual..."
                        />
                      </Field>

                      <Field label="Nueva Contraseña" hint="Mínimo 6 caracteres">
                        <input
                          type={showPass ? 'text' : 'password'}
                          className="field"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Tu nueva clave..."
                        />
                      </Field>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-lift"
                  >
                    <Save size={15} />
                    <span>{savingProfile ? 'Guardando…' : 'Guardar Datos de Perfil'}</span>
                  </button>
                </form>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA 2: EMPRESA & FISCAL ================= */}
          {activeTab === 'empresa' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              <LiquidCard>
                <form onSubmit={handleSaveCompany} className="space-y-5">
                  <div className="border-b border-white/10 pb-3">
                    <h3 className="font-display text-base font-bold text-sand-50">Identidad Corporativa & Fiscal</h3>
                    <p className="text-xs text-sand-200/60">
                      Datos formales utilizados para recibos, cotizaciones y comprobantes contables.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nombre Comercial">
                      <input
                        className="field"
                        value={compName}
                        onChange={(e) => setCompName(e.target.value)}
                        placeholder="Ej. Infinite Smells"
                        required
                      />
                    </Field>

                    <Field label="Razón Social / Nombre Legal">
                      <input
                        className="field"
                        value={compLegalName}
                        onChange={(e) => setCompLegalName(e.target.value)}
                        placeholder="Ej. Infinite Smells SRL"
                      />
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="RNC / Cédula Fiscal" hint="Registro Nacional de Contribuyentes">
                      <input
                        className="field font-mono"
                        value={compRnc}
                        onChange={(e) => setCompRnc(e.target.value)}
                        placeholder="1-32-XXXXX-X"
                      />
                    </Field>

                    <Field label="Teléfono de la Sede Principal">
                      <input
                        className="field font-mono"
                        value={compPhone}
                        onChange={(e) => setCompPhone(e.target.value)}
                        placeholder="809-249-8196"
                      />
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Correo Corporativo">
                      <input
                        className="field"
                        type="email"
                        value={compEmail}
                        onChange={(e) => setCompEmail(e.target.value)}
                        placeholder="contacto@infinitesmells.com"
                      />
                    </Field>

                    <Field label="Moneda de Facturación">
                      <select
                        className="field cursor-pointer"
                        value={compCurrency}
                        onChange={(e) => setCompCurrency(e.target.value)}
                      >
                        <option value="DOP" className="bg-[#07130b]">DOP (RD$ - Peso Dominicano)</option>
                        <option value="USD" className="bg-[#07130b]">USD ($ - Dólar Estadounidense)</option>
                      </select>
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Dirección Central / Ubicación">
                      <input
                        className="field"
                        value={compAddress}
                        onChange={(e) => setCompAddress(e.target.value)}
                        placeholder="San Francisco de Macorís, Rep. Dom."
                      />
                    </Field>

                    <Field label="ITBIS / Impuesto por Defecto (%)" hint="Aplicable a facturas y reportes">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        className="field font-mono"
                        value={compTax}
                        onChange={(e) => setCompTax(e.target.value)}
                        placeholder="18"
                      />
                    </Field>
                  </div>

                  <button
                    type="submit"
                    disabled={savingCompany}
                    className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-lift"
                  >
                    <Save size={15} />
                    <span>{savingCompany ? 'Guardando…' : 'Guardar Información de Empresa'}</span>
                  </button>
                </form>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA 3: APARIENCIA (CLARO / OSCURO) ================= */}
          {activeTab === 'apariencia' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              <LiquidCard>
                <div className="border-b border-white/10 pb-3">
                  <h3 className="font-display text-base font-bold text-sand-50">Tema y Preferencias Visuales</h3>
                  <p className="text-xs text-sand-200/60">
                    Personaliza la experiencia visual del panel administrativo y el catálogo en tiempo real.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3 pt-2">
                  {/* Tarjeta Modo Oscuro */}
                  <div
                    onClick={() => handleSelectTheme('dark')}
                    className={`rounded-2xl border p-4 cursor-pointer transition-all duration-200 ${
                      theme === 'dark'
                        ? 'border-emerald-500 bg-emerald-950/30 shadow-lift ring-2 ring-emerald-500/20'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-black text-sand-100 border border-white/10">
                        <Moon size={18} />
                      </span>
                      {theme === 'dark' && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <Check size={12} /> Activo
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-sm font-bold text-sand-50">Modo Oscuro</h4>
                    <p className="text-xs text-sand-200/60 mt-1">
                      Fondo carbón y verde esmeralda Infinite Smells. Ideal para baja fatiga visual.
                    </p>
                  </div>

                  {/* Tarjeta Modo Claro */}
                  <div
                    onClick={() => handleSelectTheme('light')}
                    className={`rounded-2xl border p-4 cursor-pointer transition-all duration-200 ${
                      theme === 'light'
                        ? 'border-emerald-500 bg-emerald-950/30 shadow-lift ring-2 ring-emerald-500/20'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-sand-100 text-amber-900 border border-black/10">
                        <Sun size={18} />
                      </span>
                      {theme === 'light' && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <Check size={12} /> Activo
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-sm font-bold text-sand-50">Modo Claro</h4>
                    <p className="text-xs text-sand-200/60 mt-1">
                      Fondos crema, arena y alto contraste diurno para entornos muy iluminados.
                    </p>
                  </div>

                  {/* Tarjeta Automático / Sistema */}
                  <div
                    onClick={() => handleSelectTheme('system')}
                    className={`rounded-2xl border p-4 cursor-pointer transition-all duration-200 ${
                      theme === 'system'
                        ? 'border-emerald-500 bg-emerald-950/30 shadow-lift ring-2 ring-emerald-500/20'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-sand-100 border border-white/10">
                        <Palette size={18} />
                      </span>
                      {theme === 'system' && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <Check size={12} /> Activo
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-sm font-bold text-sand-50">Automático</h4>
                    <p className="text-xs text-sand-200/60 mt-1">
                      Sincronizado automáticamente con el modo de pantalla de tu dispositivo.
                    </p>
                  </div>
                </div>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA 4: EDITAR PÁGINA & REDES SOCIALES ================= */}
          {activeTab === 'tienda' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              <LiquidCard>
                <form onSubmit={handleSaveStoreSettings} className="space-y-6">
                  <div className="border-b border-white/10 pb-3">
                    <h3 className="font-display text-base font-bold text-sand-50">
                      Personalización del Catálogo Online & Redes
                    </h3>
                    <p className="text-xs text-sand-200/60">
                      Modifica el logo, eslogan y las redes sociales que tus clientes ven en el catálogo y comprobantes.
                    </p>
                  </div>

                  {/* SECCIÓN LOGO (SUBIDA DIRECTA DESDE EL DISPOSITIVO) */}
                  <div className="config-subcard rounded-2xl border border-black/10 bg-black/[0.03] dark:border-white/10 dark:bg-black/30 p-5 space-y-4 shadow-sm dark:shadow-none">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-sand-100 block">
                        Logo de la Tienda
                      </label>
                      {storeLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setStoreLogoUrl('')}
                          className="text-xs text-rose-400/80 hover:text-rose-300 transition cursor-pointer"
                        >
                          Restablecer predeterminado (/logo.png)
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-2 border-emerald-500/40 bg-white dark:bg-black/60 shadow-md overflow-hidden group">
                        <img
                          src={storeLogoUrl.trim() || '/logo.png'}
                          alt={storeName || company?.name || 'Logo'}
                          className="h-full w-full object-contain p-1"
                          onError={(e) => {
                            ;(e.target as HTMLImageElement).src = '/logo.png'
                          }}
                        />
                        {uploadingLogo && (
                          <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-[10px] text-white font-bold animate-pulse">
                            Subiendo…
                          </div>
                        )}
                      </div>

                      <div className="flex-1 w-full space-y-2.5">
                        <p className="text-xs text-sand-200/70 leading-relaxed">
                          Sube el logo de tu marca directamente desde tu computadora o teléfono (PNG, JPG, SVG o WEBP). Se actualizará de inmediato en el encabezado del catálogo y comprobantes.
                        </p>

                        <div>
                          <input
                            type="file"
                            id="logo-file-picker"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                          <label
                            htmlFor="logo-file-picker"
                            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 cursor-pointer"
                          >
                            <UploadCloud size={16} />
                            <span>{uploadingLogo ? 'Cargando imagen…' : 'Subir logo desde este dispositivo'}</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* IDENTIDAD DE MARCA */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nombre en el Catálogo">
                      <input
                        className="field"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder="Infinite Smells"
                        required
                      />
                    </Field>

                    <Field label="WhatsApp de Pedidos" hint="Con código de país. Ej: 18092498196">
                      <input
                        className="field font-mono"
                        value={storeWa}
                        onChange={(e) => setStoreWa(e.target.value)}
                        placeholder="18092498196"
                        required
                      />
                    </Field>
                  </div>

                  <Field label="Eslogan o Frase de Presentación">
                    <input
                      className="field"
                      value={storeSlogan}
                      onChange={(e) => setStoreSlogan(e.target.value)}
                      placeholder="Fragancias exclusivas 100% originales que definen tu presencia."
                    />
                  </Field>

                  {/* REDES SOCIALES */}
                  <div className="space-y-4 pt-3 border-t border-white/10">
                    <div>
                      <h4 className="font-semibold text-sm text-sand-50">Enlaces de Redes Sociales</h4>
                      <p className="text-xs text-sand-200/50">
                        Estos enlaces se mostrarán en los botones de contacto del pie de página y menú del catálogo.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <Field label="Instagram" hint="Enlace directo a tu perfil">
                        <div className="relative">
                          <input
                            className="field pl-9"
                            value={storeInstagram}
                            onChange={(e) => setStoreInstagram(e.target.value)}
                            placeholder="https://www.instagram.com/infinitesmells_jc"
                          />
                          <Instagram size={15} className="absolute left-3 top-3 text-rose-400" />
                        </div>
                      </Field>

                      <Field label="TikTok" hint="Enlace directo a tu cuenta">
                        <input
                          className="field"
                          value={storeTiktok}
                          onChange={(e) => setStoreTiktok(e.target.value)}
                          placeholder="https://www.tiktok.com/@infinite.smells"
                        />
                      </Field>

                      <Field label="Facebook" hint="Enlace a tu página de Facebook">
                        <div className="relative">
                          <input
                            className="field pl-9"
                            value={storeFacebook}
                            onChange={(e) => setStoreFacebook(e.target.value)}
                            placeholder="https://www.facebook.com/share/..."
                          />
                          <Facebook size={15} className="absolute left-3 top-3 text-blue-400" />
                        </div>
                      </Field>
                    </div>
                  </div>

                  {/* SECCIÓN CUENTAS BANCARIAS PARA TRANSFERENCIAS */}
                  <div className="space-y-4 pt-5 border-t border-white/10">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-sm text-sand-50 flex items-center gap-1.5">
                            <CreditCard size={16} className="text-emerald-400" /> Cuentas Bancarias para Transferencias
                          </h4>
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
                            {bankAccounts.length} {bankAccounts.length === 1 ? 'cuenta' : 'cuentas'}
                          </span>
                        </div>
                        <p className="text-xs text-sand-200/60 mt-0.5">
                          Estas cuentas se mostrarán a tus clientes cuando seleccionen pago por transferencia en el carrito.
                          Si no agregas ninguna cuenta, a tus clientes les aparecerá un aviso de que no hay datos disponibles.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddBankAccount}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-2 text-xs shadow-sm transition active:scale-95 shrink-0 self-start sm:self-auto cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Agregar Cuenta Bancaria</span>
                      </button>
                    </div>

                    {bankAccounts.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-2">
                        <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-white/[0.04] text-sand-200/50">
                          <Landmark size={20} />
                        </div>
                        <p className="text-xs font-medium text-sand-100">
                          No tienes cuentas bancarias configuradas
                        </p>
                        <p className="text-[11px] text-sand-200/50 max-w-md mx-auto">
                          Al estar vacío, en la página del carrito aparecerá un mensaje indicando que la tienda no tiene datos bancarios y se les sugerirá pagar en efectivo o por WhatsApp.
                        </p>
                        <button
                          type="button"
                          onClick={handleAddBankAccount}
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-4 cursor-pointer"
                        >
                          <Plus size={13} /> Agregar una cuenta bancaria ahora
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {bankAccounts.map((acc, idx) => (
                          <div
                            key={acc.id || idx}
                            className="config-subcard rounded-2xl border border-black/10 bg-black/[0.03] dark:border-white/10 dark:bg-black/30 p-4 space-y-4 shadow-sm dark:shadow-none animate-fade-in"
                          >
                            <div className="flex items-center justify-between border-b border-white/5 pb-2">
                              <span className="text-xs font-bold text-sand-100 flex items-center gap-2">
                                <span className="grid h-5 w-5 place-items-center rounded-md bg-emerald-500/20 text-[10px] font-mono text-emerald-300 font-bold">
                                  {idx + 1}
                                </span>
                                <span>{acc.bank.trim() ? acc.bank : `Cuenta Bancaria #${idx + 1}`}</span>
                                {acc.type && (
                                  <span className="text-[10px] text-sand-200/50 font-normal">
                                    ({acc.type})
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveBankAccount(idx)}
                                className="flex items-center gap-1 text-[11px] text-rose-400/80 hover:text-rose-300 transition cursor-pointer"
                                title="Eliminar cuenta"
                              >
                                <Trash2 size={13} />
                                <span>Eliminar</span>
                              </button>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Nombre del Banco" hint="Ej: Banreservas, BHD, Popular, Qik...">
                                <input
                                  className="field"
                                  value={acc.bank}
                                  onChange={(e) => handleUpdateBankAccount(idx, 'bank', e.target.value)}
                                  placeholder="Ej: Banreservas"
                                  required
                                />
                              </Field>

                              <Field label="Tipo de Cuenta">
                                <select
                                  className="field"
                                  value={acc.type || 'Cta. Ahorros'}
                                  onChange={(e) => handleUpdateBankAccount(idx, 'type', e.target.value)}
                                >
                                  <option value="Cta. Ahorros">Cta. Ahorros</option>
                                  <option value="Cta. Corriente">Cta. Corriente</option>
                                  <option value="Cta. Nómina">Cta. Nómina</option>
                                  <option value="Cta. Dólares">Cta. Dólares</option>
                                </select>
                              </Field>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-3">
                              <Field label="Número de Cuenta">
                                <input
                                  className="field font-mono font-bold"
                                  value={acc.account}
                                  onChange={(e) => handleUpdateBankAccount(idx, 'account', e.target.value)}
                                  placeholder="Ej: 9607214953"
                                  required
                                />
                              </Field>

                              <Field label="Titular de la Cuenta">
                                <input
                                  className="field"
                                  value={acc.holder}
                                  onChange={(e) => handleUpdateBankAccount(idx, 'holder', e.target.value)}
                                  placeholder="Nombre completo del titular"
                                  required
                                />
                              </Field>

                              <Field label="Cédula / RNC (Opcional)">
                                <input
                                  className="field font-mono"
                                  value={acc.cedula}
                                  onChange={(e) => handleUpdateBankAccount(idx, 'cedula', e.target.value)}
                                  placeholder="402-XXXXXXX-X"
                                />
                              </Field>
                            </div>

                            {acc.bank && acc.account && (
                              <div className="rounded-xl bg-emerald-500/[0.07] border border-emerald-500/20 px-3 py-2 text-[11px] text-emerald-300 flex items-center justify-between">
                                <span className="truncate">
                                  <strong>Vista previa:</strong> {acc.bank} · {acc.type || 'Cta. Ahorros'} · {acc.account} ({acc.holder})
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingStore}
                    className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-lift"
                  >
                    <Save size={15} />
                    <span>{savingStore ? 'Guardando…' : 'Guardar Cambios de Tienda Online'}</span>
                  </button>
                </form>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA 5: TARIFAS DE ENVÍOS (SIN SFM) ================= */}
          {activeTab === 'envios' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              <LiquidCard>
                <form onSubmit={handleSaveShipping} className="space-y-5">
                  <div className="border-b border-white/10 pb-3">
                    <h3 className="font-display text-base font-bold text-sand-50">Tarifas de Envíos según Zona</h3>
                    <p className="text-xs text-sand-200/60">
                      Asigna los costos de envío que tus clientes podrán seleccionar al realizar pedidos en el carrito.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Delivery (RD$)" hint="Urbano / Motor local">
                      <input
                        className="field font-mono font-semibold"
                        type="number"
                        min="0"
                        step="1"
                        value={feeDelivery}
                        onChange={(e) => setFeeDelivery(e.target.value)}
                        required
                      />
                    </Field>

                    <Field label="Otra ciudad / Provincias (RD$)" hint="Envío nacional / Provincias">
                      <input
                        className="field font-mono font-semibold"
                        type="number"
                        min="0"
                        step="1"
                        value={feeOtherCity}
                        onChange={(e) => setFeeOtherCity(e.target.value)}
                        required
                      />
                    </Field>
                  </div>

                  <button
                    type="submit"
                    disabled={savingShipping}
                    className="btn-primary inline-flex items-center gap-2 cursor-pointer shadow-lift"
                  >
                    <Save size={15} />
                    <span>{savingShipping ? 'Guardando…' : 'Guardar Tarifas de Envío'}</span>
                  </button>
                </form>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA MAYORISTAS: CONDICIONES B2B ================= */}
          {activeTab === 'mayoristas' && !isFreePlan && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              <LiquidCard>
                <form onSubmit={handleSaveWholesale} className="space-y-5">
                  <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-base font-bold text-sand-50 flex items-center gap-2">
                        <Crown size={16} className="text-purple-400" /> Condiciones de Venta al por Mayor
                      </h3>
                      <p className="text-xs text-sand-200/60 mt-0.5">
                        Define los requisitos obligatorios para que un cliente mayorista pueda procesar su pedido.
                      </p>
                    </div>
                    <span className="rounded-full bg-purple-500/20 border border-purple-500/30 px-3 py-0.5 text-xs font-bold text-purple-300">
                      B2B
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Mínimo de Unidades por Pedido"
                      hint="Frascos surtidos necesarios para procesar la orden"
                    >
                      <div className="relative">
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          step="1"
                          required
                          className="field !py-2 font-mono font-bold text-sm text-purple-200 !border-purple-500/40 bg-purple-950/20"
                          value={wholesaleMinUnits}
                          onChange={(e) => setWholesaleMinUnits(e.target.value)}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-purple-300 font-bold pointer-events-none">
                          uds
                        </span>
                      </div>
                    </Field>

                    <Field
                      label="Monto Mínimo de Compra (RD$)"
                      hint="Opcional. Coloca 0 si solo aplica por unidades"
                    >
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          step="100"
                          className="field !py-2 font-mono font-bold text-sm text-sand-50"
                          value={wholesaleMinAmount}
                          onChange={(e) => setWholesaleMinAmount(e.target.value)}
                          placeholder="0 = Desactivado"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-sand-200/50 font-bold pointer-events-none">
                          RD$
                        </span>
                      </div>
                    </Field>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                    <h4 className="text-xs font-bold text-sand-100 uppercase tracking-wider">
                      Reglas del Carrito y Catálogo Mayorista
                    </h4>
                    <ul className="space-y-2 text-xs text-sand-200/70 list-disc pl-4 leading-relaxed">
                      <li>
                        <strong>Validación en Carrito:</strong> Si el mayorista intenta pagar con menos de{' '}
                        <strong className="text-purple-300">{wholesaleMinUnits || 3} unidades</strong>, el botón de compra se bloquea y se le muestra una barra de progreso indicándole cuántos frascos le faltan.
                      </li>
                      <li>
                        <strong>Visibilidad de Mercancía:</strong> Solo los productos a los que les hayas asignado un <em>Precio al por Mayor</em> en el inventario serán visibles para los clientes mayoristas.
                      </li>
                    </ul>
                  </div>

                  <button
                    type="submit"
                    disabled={savingWholesale}
                    className="rounded-full bg-purple-600 hover:bg-purple-500 text-white font-bold px-5 py-2.5 text-xs shadow-lift transition flex items-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    <Save size={15} />
                    <span>{savingWholesale ? 'Guardando…' : 'Guardar Condiciones Mayoristas'}</span>
                  </button>
                </form>
              </LiquidCard>
            </div>
          )}

          {/* ================= PESTAÑA 6: SEGURIDAD & ZONA DE PELIGRO ================= */}
          {activeTab === 'seguridad' && (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              {/* APARTADO: PERSONALIZAR CONTRASEÑA DE BORRAR TODO POR USUARIO */}
              <LiquidCard>
                <form onSubmit={handleSaveDangerPin} className="space-y-5">
                  <div className="border-b border-white/10 pb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-sand-50 flex items-center gap-2">
                        <Key size={16} className="text-amber-400" /> Clave Personal de Autorización para Zona de Peligro
                      </h3>
                      <p className="text-xs text-sand-200/60 mt-0.5">
                        Cada usuario puede asignar su propia clave para confirmar acciones destructivas (como borrar todo).
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold border shrink-0 ${
                        hasCustomDangerPin
                          ? 'bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                          : 'bg-amber-500/20 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      {hasCustomDangerPin ? 'CLAVE PERSONALIZADA ACTIVA' : 'PREDETERMINADA (LOGIN)'}
                    </span>
                  </div>

                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 dark:border-white/10 dark:bg-black/25 p-4 text-xs text-amber-900 dark:text-sand-200/70 leading-relaxed space-y-1 shadow-sm dark:shadow-none">
                    <p>
                      <strong>¿Cómo funciona?</strong> Por defecto, tu clave de confirmación es tu{' '}
                      <span className="text-amber-950 dark:text-sand-100 font-bold">contraseña de inicio de sesión</span>.
                    </p>
                    <p>
                      Si deseas un PIN o clave secreta exclusiva para borrar datos, puedes personalizarla aquí abajo.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nueva Clave Personalizada para Borrar" hint="Mínimo 4 caracteres (ej. PIN o clave)">
                      <input
                        type="password"
                        className="field font-mono"
                        value={newDangerPin}
                        onChange={(e) => setNewDangerPin(e.target.value)}
                        placeholder="Ingresa tu nueva clave de peligro..."
                        required
                      />
                    </Field>

                    <Field label="Contraseña Actual de Acceso" hint="Para autorizar la asignación">
                      <input
                        type="password"
                        className="field"
                        value={authForDangerPin}
                        onChange={(e) => setAuthForDangerPin(e.target.value)}
                        placeholder="Tu contraseña de inicio de sesión..."
                        required
                      />
                    </Field>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPin}
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 cursor-pointer"
                  >
                    <Key size={14} />
                    <span>{savingPin ? 'Guardando…' : 'Asignar / Cambiar Mi Clave de Peligro'}</span>
                  </button>
                </form>
              </LiquidCard>

              {/* SECCIÓN RESPALDO & CENTRO DE DATOS */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 space-y-4 backdrop-blur-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                      Respaldo antes de borrar
                    </span>
                    <h3 className="font-display text-base font-bold text-sand-50">
                      Copias de Seguridad & Exportación
                    </h3>
                    <p className="text-xs text-sand-200/60 mt-0.5">
                      Descarga una copia completa de tu catálogo, clientes e historial en Excel antes de reiniciar datos.
                    </p>
                  </div>
                  <Link
                    href="/admin/datos"
                    className="self-start rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 px-4 py-2 text-xs font-bold text-sand-100 transition shrink-0"
                  >
                    Ir a Centro de Datos →
                  </Link>
                </div>
              </div>

              {/* ZONA DE PELIGRO: BORRAR TODO */}
              <div className="config-danger-zone rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-gradient-to-br dark:from-rose-950/20 dark:via-black/40 dark:to-black/60 p-6 space-y-4 backdrop-blur-xl shadow-sm dark:shadow-lift">
                <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <h2 className="font-display text-lg font-bold text-rose-950 dark:text-sand-50">Zona de Peligro: Reiniciar Historial</h2>
                </div>
                <p className="text-xs leading-relaxed text-rose-900/80 dark:text-sand-200/70">
                  Esta acción borra permanentemente todos los pedidos, las ventas de mostrador (POS), el historial de
                  cambios de estados, los registros de gastos y los movimientos de caja. Tu catálogo de productos,
                  existencias actuales y clientes se mantendrán intactos.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setResetAuthKey('')
                      setShowResetModal(true)
                    }}
                    className="inline-flex items-center gap-2 rounded-2xl border border-rose-600 dark:border-rose-500/40 bg-rose-600 hover:bg-rose-500 text-white dark:bg-rose-500/10 dark:hover:bg-rose-500/20 dark:text-rose-300 px-4 py-2.5 text-xs font-bold shadow-sm transition active:scale-95 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4 text-white dark:text-rose-400" />
                    <span>Borrar historial de ventas y pedidos</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN CON CLAVE PERSONALIZADA DE BORRADO */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in">
          <div
            className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-[#0e1711] p-6 shadow-2xl space-y-5 text-sand-50 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0 shadow-sm">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-sand-50">Confirmar Eliminación</h3>
                  <p className="text-xs text-rose-300/70 mt-0.5">Esta acción no se puede deshacer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-rose-500/25 bg-rose-950/25 p-3.5 text-xs leading-relaxed text-rose-200 space-y-1">
              <p>
                Para autorizar el borrado total de ventas y movimientos de caja, ingresa tu clave:
              </p>
              <p className="text-[11px] text-rose-300/60">
                {hasCustomDangerPin
                  ? '• Tu clave personalizada para Zona de Peligro'
                  : '• Tu contraseña de inicio de sesión de usuario'}
              </p>
            </div>

            <Field label="Contraseña de Autorización">
              <input
                type="password"
                className="field !border-white/15 !bg-black/50 !text-sand-50 placeholder:text-sand-200/30 focus:!border-rose-500 py-2.5 text-sm"
                placeholder={hasCustomDangerPin ? 'Ingresa tu clave de peligro...' : 'Ingresa tu contraseña de login...'}
                autoFocus
                value={resetAuthKey}
                onChange={(e) => setResetAuthKey(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleExecuteResetHistory()
                }}
              />
            </Field>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                disabled={resettingHistory}
                className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-semibold text-sand-200 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteResetHistory}
                disabled={resettingHistory || !resetAuthKey}
                className="inline-flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-xs font-bold text-white shadow-lift transition disabled:opacity-40 disabled:pointer-events-none active:scale-95 cursor-pointer"
              >
                {resettingHistory ? (
                  'Eliminando…'
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Confirmar y Borrar Todo
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PARA MEJORAR A PLAN PRO / ENTERPRISE */}
      <PlanUpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        companyName={company?.name || 'Mi Negocio'}
        currentLimitMsg="Los módulos de Identidad Fiscal de Empresa, Personalización de Tienda Online, Tarifas de Envíos y Ventas al por Mayor (B2B) están disponibles a partir del Plan Pro."
      />
    </div>
  )
}
