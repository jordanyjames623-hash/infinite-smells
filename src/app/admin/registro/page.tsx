'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Sparkles,
  Store,
  Mail,
  Lock,
  Phone,
  User,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'
import { LogoMark } from '@/components/site/Logo'
import { registerNewTenantAction } from '@/actions/saas'
import { getSupabase } from '@/lib/supabase/client'

export default function RegistroPage() {
  const router = useRouter()
  const supabase = getSupabase()

  const [fullName, setFullName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!fullName.trim() || !businessName.trim() || !email.trim() || !password) {
      setErrorMsg('Por favor completa todos los campos requeridos')
      return
    }

    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres')
      return
    }

    setBusy(true)
    try {
      const res = await registerNewTenantAction({
        fullName: fullName.trim(),
        businessName: businessName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
      })

      if (!res.success) {
        setErrorMsg(res.error || 'Error al registrar la empresa')
        setBusy(false)
        return
      }

      setSuccess(true)

      // Iniciar sesión automáticamente en el cliente
      const { error: loginErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })

      if (!loginErr) {
        setTimeout(() => {
          router.push('/admin')
        }, 1200)
      } else {
        setTimeout(() => {
          router.push('/admin/login')
        }, 1500)
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error inesperado durante el registro')
      setBusy(false)
    }
  }

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center bg-[#07130b] px-4 py-12 text-sand-50">
      {/* Fondo ambiental Liquid Glass */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-army-700/20 blur-[140px]" />
        <div className="absolute bottom-0 right-1/4 h-[30rem] w-[30rem] rounded-full bg-emerald-900/15 blur-[150px]" />
      </div>

      <div className="w-full max-w-md space-y-6">
        {/* BRANDING */}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark className="h-10 w-10 text-sand-200" />
            <span className="font-display text-2xl font-bold tracking-wide text-sand-50">
              Infinite Platform
            </span>
          </Link>
          <p className="text-xs text-sand-200/60">
            Crea tu cuenta de comercio y comienza a vender hoy con el <strong>Plan Free</strong>.
          </p>
        </div>

        {/* TARJETA DE FORMULARIO */}
        <div className="rounded-[32px] border border-white/10 bg-white/[0.03] p-7 backdrop-blur-2xl shadow-lift space-y-5">
          {success ? (
            <div className="text-center space-y-3 py-6 animate-fade-in">
              <CheckCircle2 size={48} className="text-emerald-400 mx-auto animate-bounce" />
              <h3 className="font-display text-xl font-bold text-sand-50">¡Tienda registrada con éxito!</h3>
              <p className="text-xs text-sand-200/70">
                Tu empresa ha sido dada de alta con el <strong>Plan Free</strong>. Iniciando sesión en tu panel...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-200 animate-fade-in">
                  <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* PLAN FREE BADGE */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-emerald-400" />
                  <div>
                    <span className="font-bold text-sand-50 block">Plan Free Incluido</span>
                    <span className="text-[10px] text-sand-200/60">Hasta 25 productos y 40 ventas/mes</span>
                  </div>
                </div>
                <span className="font-mono font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full text-[10px]">
                  GRATIS
                </span>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                  Tu nombre y apellido
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                  <input
                    type="text"
                    required
                    placeholder="Ej. Carlos Santana"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-4 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                  Nombre de tu negocio o perfumería
                </label>
                <div className="relative">
                  <Store size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                  <input
                    type="text"
                    required
                    placeholder="Ej. Fragancias del Caribe"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-4 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                    <input
                      type="email"
                      required
                      placeholder="tienda@correo.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-3 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                    WhatsApp (Teléfono)
                  </label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                    <input
                      type="tel"
                      required
                      placeholder="8095551234"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-3 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                  Contraseña de acceso
                </label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                  <input
                    type="password"
                    required
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-4 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 mt-2"
              >
                <span>{busy ? 'Creando tu tienda…' : 'Crear Cuenta y Empezar Gratis'}</span>
                <ArrowRight size={15} />
              </button>
            </form>
          )}

          <div className="text-center pt-2 border-t border-white/10">
            <p className="text-xs text-sand-200/60">
              ¿Ya tienes una cuenta registrada?{' '}
              <Link href="/admin/login" className="font-bold text-emerald-400 hover:underline">
                Inicia sesión aquí
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
