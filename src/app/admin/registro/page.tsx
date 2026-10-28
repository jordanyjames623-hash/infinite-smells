'use client'

import { useState, useEffect } from 'react'
import Script from 'next/script'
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
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  KeyRound,
  RefreshCw,
  MailCheck,
} from 'lucide-react'
import { LogoMark } from '@/components/site/Logo'
import { registerNewTenantAction, confirmTenantEmailAction } from '@/actions/saas'
import { getSupabase } from '@/lib/supabase/client'

export default function RegistroPage() {
  const router = useRouter()
  const supabase = getSupabase()

  // Paso: 'form' | 'verify'
  const [step, setStep] = useState<'form' | 'verify'>('form')

  const [fullName, setFullName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')

  // Código OTP de 6 dígitos
  const [otpCode, setOtpCode] = useState('')
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpError, setOtpError] = useState<string | null>(null)

  // Reenvío de código y temporizador
  const [resendBusy, setResendBusy] = useState(false)
  const [resendTimer, setResendTimer] = useState(0)
  const [resendMsg, setResendMsg] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  // Temporizador regresivo para reenvío (60 segundos)
  useEffect(() => {
    if (resendTimer <= 0) return
    const interval = setInterval(() => {
      setResendTimer((t) => (t > 0 ? t - 1 : 0))
    }, 1000)
    return () => clearInterval(interval)
  }, [resendTimer])

  // 1. Envío del formulario de registro
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    const cleanEmail = email.trim().toLowerCase()
    const cleanName = fullName.trim()
    const cleanBusiness = businessName.trim()
    const cleanPhone = phone.trim()

    if (!cleanName || !cleanBusiness || !cleanEmail || !password) {
      setErrorMsg('Por favor completa todos los campos requeridos')
      return
    }

    // SEC-026: mínimo 8 (igual que en servidor).
    if (password.length < 8) {
      setErrorMsg('La contraseña debe tener al menos 8 caracteres')
      return
    }

    setBusy(true)
    try {
      // Registrar usuario en Supabase Auth (desencadena envío del código de confirmación por correo)
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
            phone: cleanPhone,
            business_name: cleanBusiness,
          },
        },
      })

      if (signUpErr) {
        if (
          signUpErr.message.includes('already') ||
          signUpErr.message.toLowerCase().includes('already registered')
        ) {
          // SEC-039: genérico, sin confirmar que el correo existe.
          setErrorMsg('No pudimos completar el registro. Si ya tienes una cuenta, inicia sesión con tus credenciales.')
        } else {
          setErrorMsg(signUpErr.message)
        }
        setBusy(false)
        return
      }

      const userId = signUpData.user?.id

      // Dar de alta la empresa en la base de datos (inactiva hasta confirmar el código)
      // SEC-039: token de Turnstile si el widget está activo.
      const turnEl = document.querySelector('input[name="cf-turnstile-response"]') as HTMLInputElement | null
      const res = await registerNewTenantAction({
        userId,
        fullName: cleanName,
        businessName: cleanBusiness,
        email: cleanEmail,
        phone: cleanPhone,
        password,
        turnstileToken: turnEl?.value || null,
      })

      if (!res.success) {
        setErrorMsg(res.error || 'Error al registrar la empresa')
        setBusy(false)
        return
      }

      // Si por configuración del proyecto ya vino confirmado
      if (signUpData.user?.email_confirmed_at) {
        await confirmTenantEmailAction(cleanEmail, userId)
        setSuccess(true)
        setTimeout(() => router.push('/admin'), 1000)
        return
      }

      // Transición al paso de confirmación por código
      setStep('verify')
      setResendTimer(60)
      setResendMsg('Te hemos enviado un código de confirmación a tu correo electrónico.')
    } catch (err: any) {
      setErrorMsg(err.message || 'Error inesperado durante el registro')
    } finally {
      setBusy(false)
    }
  }

  // 2. Verificación del código de confirmación (OTP)
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setOtpError(null)

    const cleanCode = otpCode.trim().replace(/\s+/g, '')
    if (!cleanCode || cleanCode.length < 6) {
      setOtpError('Ingresa el código completo de 6 dígitos que recibiste en tu correo.')
      return
    }

    setOtpBusy(true)
    try {
      const cleanEmail = email.trim().toLowerCase()

      // Verificar OTP tipo signup
      let verifyRes = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'signup',
      })

      // Fallback a tipo email
      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'email',
        })
      }

      if (verifyRes.error) {
        setOtpError('El código ingresado es incorrecto o ha expirado. Verifica e intenta de nuevo.')
        setOtpBusy(false)
        return
      }

      // Activar perfil y empresa en la base de datos
      await confirmTenantEmailAction(cleanEmail, verifyRes.data?.user?.id)

      setSuccess(true)
      setTimeout(() => {
        router.push('/admin')
      }, 1200)
    } catch (err: any) {
      setOtpError(err.message || 'Error al validar el código.')
    } finally {
      setOtpBusy(false)
    }
  }

  // 3. Reenviar código de confirmación
  const handleResendCode = async () => {
    if (resendTimer > 0 || resendBusy) return
    setResendBusy(true)
    setOtpError(null)
    setResendMsg(null)

    try {
      const cleanEmail = email.trim().toLowerCase()
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
      })

      if (error) {
        setOtpError(error.message || 'No se pudo reenviar el código. Intenta de nuevo.')
      } else {
        setResendTimer(60)
        setResendMsg('¡Nuevo código enviado! Revisa tu bandeja de entrada o spam.')
      }
    } catch (err: any) {
      setOtpError(err.message || 'Error al reenviar el código.')
    } finally {
      setResendBusy(false)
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
            {step === 'form'
              ? 'Crea tu cuenta de comercio y comienza a vender hoy con el Plan Free.'
              : 'Verificación de seguridad requerida para activar tu tienda.'}
          </p>
        </div>

        {/* TARJETA DE FORMULARIO O CONFIRMACIÓN */}
        <div className="rounded-[32px] border border-white/10 bg-white/[0.03] p-7 backdrop-blur-2xl shadow-lift space-y-5">
          {success ? (
            <div className="text-center space-y-3 py-6 animate-fade-in">
              <CheckCircle2 size={48} className="text-emerald-400 mx-auto animate-bounce" />
              <h3 className="font-display text-xl font-bold text-sand-50">¡Correo verificado con éxito!</h3>
              <p className="text-xs text-sand-200/70">
                Tu tienda ha sido activada en <strong>Infinite Platform</strong>. Iniciando sesión en tu panel...
              </p>
            </div>
          ) : step === 'verify' ? (
            /* ================= PASO 2: CONFIRMAR CÓDIGO DE CORREO ================= */
            <form onSubmit={handleVerifyOtp} className="space-y-4 animate-fade-in">
              <div className="text-center space-y-2 pb-1">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 mx-auto">
                  <MailCheck size={24} />
                </div>
                <h3 className="font-display text-xl font-bold text-sand-50">
                  Revisa tu correo
                </h3>
                <p className="text-xs text-sand-200/70 leading-relaxed">
                  Enviamos un código de confirmación de 6 dígitos a:
                  <strong className="block text-emerald-300 font-mono text-sm mt-0.5 break-all">
                    {email}
                  </strong>
                </p>
              </div>

              {resendMsg && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-300 animate-fade-in">
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
                  <span>{resendMsg}</span>
                </div>
              )}

              {otpError && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-200 animate-fade-in">
                  <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
                  <span>{otpError}</span>
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1 text-center">
                  Código de Confirmación (6 dígitos)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    maxLength={8}
                    autoFocus
                    placeholder="123456"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9a-zA-Z]/g, '').toUpperCase())}
                    className="w-full rounded-2xl border border-emerald-500/40 bg-black/60 px-4 py-3.5 text-center font-mono text-2xl font-bold tracking-[0.35em] text-emerald-300 outline-none focus:border-emerald-400 shadow-inner"
                  />
                </div>
                <span className="block text-[10px] text-center text-sand-200/50 mt-1">
                  No podrás acceder a tu tienda hasta verificar este código
                </span>
              </div>

              <button
                type="submit"
                disabled={otpBusy || otpCode.trim().length < 6}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                <span>{otpBusy ? 'Comprobando código…' : 'Confirmar Código y Entrar'}</span>
                <ArrowRight size={15} />
              </button>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs">
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={resendTimer > 0 || resendBusy}
                  className="text-sand-200/70 hover:text-emerald-300 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw size={13} className={resendBusy ? 'animate-spin' : ''} />
                  <span>
                    {resendTimer > 0
                      ? `Reenviar código en (${resendTimer}s)`
                      : resendBusy
                      ? 'Reenviando…'
                      : '¿No recibiste el código? Reenviar'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('form')
                    setOtpError(null)
                    setOtpCode('')
                  }}
                  className="text-sand-200/50 hover:text-sand-200 transition flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  <span>Modificar datos</span>
                </button>
              </div>
            </form>
          ) : (
            /* ================= PASO 1: FORMULARIO DE REGISTRO ================= */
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
                    placeholder="Mínimo 8 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-black/40 pl-10 pr-4 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* SEC-039: Turnstile solo si hay site key pública configurada. */}
              {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
                <>
                  <Script
                    src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                    strategy="afterInteractive"
                  />
                  <div
                    className="cf-turnstile flex justify-center"
                    data-sitekey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
                  />
                </>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 mt-2 cursor-pointer"
              >
                <span>{busy ? 'Enviando código de confirmación…' : 'Crear Cuenta y Empezar Gratis'}</span>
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
