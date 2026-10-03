'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { resolveLoginIdentifierAction } from '@/actions/employees'
import { CheckCircle2 } from 'lucide-react'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
    </svg>
  )
}

// Acceso EXCLUSIVO del personal. Esta página no está enlazada desde el sitio público.
export default function LoginPage() {
  const supabase = getSupabase()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // Modo "Olvidé mi contraseña"
  const [isForgot, setIsForgot] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotBusy, setForgotBusy] = useState(false)
  const [forgotMsg, setForgotMsg] = useState('')

  const isResetSuccess = searchParams.get('reset') === 'success'

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('error')) {
      setErr('No se pudo completar el inicio de sesión. Intenta de nuevo.')
    }
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) router.replace('/admin')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function oauth(provider: 'google' | 'apple') {
    setErr('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) setErr(error.message)
  }

  async function password_(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)

    let loginEmail = identifier.trim()

    // Si el usuario ingresó un ID único de empleado (sin '@', ej: IS-101)
    if (!loginEmail.includes('@')) {
      try {
        const res = await resolveLoginIdentifierAction(loginEmail)
        if (!res.success || !res.email) {
          setBusy(false)
          return setErr(res.error || 'Código de empleado no encontrado. Verifica tu ID.')
        }
        loginEmail = res.email
      } catch {
        setBusy(false)
        return setErr('Error al verificar el ID de empleado')
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password })
    setBusy(false)
    if (error) return setErr('ID/Correo o contraseña incorrectos.')
    router.replace('/admin')
  }

  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setForgotMsg('')

    const emailToReset = forgotEmail.trim()
    if (!emailToReset) {
      setErr('Ingresa tu correo electrónico.')
      return
    }

    setForgotBusy(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(emailToReset, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      })

      if (error) {
        console.warn('Aviso auth reset password:', error.message)
      }

      // Por seguridad, se muestra mensaje neutro sin confirmar existencia
      setForgotMsg('Si el correo existe en nuestra plataforma, te hemos enviado un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o spam.')
    } catch {
      setErr('No se pudo procesar la solicitud. Intenta de nuevo más tarde.')
    } finally {
      setForgotBusy(false)
    }
  }

  return (
    <div className="relative isolate grid min-h-screen place-items-center overflow-hidden bg-ink p-6">
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="absolute -left-24 top-0 h-96 w-96 rounded-full bg-army-700/50 blur-[100px]" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-sand-300/15 blur-[100px]" />
      </div>
      <div className="glass-dark w-full max-w-md animate-sheet-in rounded-[36px] p-8 text-sand-50 sm:p-10">
        <LogoMark className="h-8 w-14 text-sand-200" />
        <h1 className="mt-6 font-display text-4xl font-semibold">
          {isForgot ? 'Recuperar Contraseña' : 'Acceso del personal'}
        </h1>
        <p className="mt-2 text-sm text-sand-200/65">
          {isForgot
            ? 'Ingresa tu correo para recibir un enlace de restablecimiento.'
            : 'Solo para el equipo autorizado de Infinite Platform.'}
        </p>

        {isResetSuccess && !isForgot && (
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-3.5 text-xs text-emerald-200 animate-fade-in">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
            <span>Contraseña actualizada correctamente. Inicia sesión con tus nuevos datos.</span>
          </div>
        )}

        {isForgot ? (
          <div className="mt-6 space-y-4">
            {forgotMsg ? (
              <div className="space-y-4 animate-fade-in">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-xs leading-relaxed text-emerald-200">
                  <p className="font-semibold text-emerald-300">¡Enlace enviado!</p>
                  <p className="mt-1">{forgotMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgot(false)
                    setForgotMsg('')
                  }}
                  className="btn w-full border border-white/20 bg-white/10 !py-3.5 text-xs text-sand-50 hover:bg-white/20 cursor-pointer"
                >
                  Volver al inicio de sesión
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-3">
                <input
                  className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40"
                  type="email"
                  placeholder="Correo electrónico registrado"
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  required
                />
                <button type="submit" disabled={forgotBusy} className="btn-light w-full !py-3.5 cursor-pointer">
                  {forgotBusy ? 'Enviando enlace…' : 'Enviar enlace para restablecer'}
                </button>
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgot(false)
                      setErr('')
                    }}
                    className="text-xs text-sand-200/60 hover:text-sand-100 transition cursor-pointer underline-offset-4 hover:underline"
                  >
                    ¿Ya te acordaste? Iniciar sesión
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <>
            <div className="mt-8 space-y-3">
              <button type="button" onClick={() => oauth('google')} className="btn w-full bg-white !py-3.5 text-ink hover:bg-sand-100 cursor-pointer">
                <GoogleIcon /> Continuar con Google
              </button>
              <button type="button" onClick={() => oauth('apple')} className="btn w-full border border-white/20 bg-black !py-3.5 text-white hover:bg-black/70 cursor-pointer">
                <AppleIcon /> Continuar con Apple
              </button>
            </div>

            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-widest text-sand-200/40">
              <span className="h-px flex-1 bg-white/10" /> o con credenciales <span className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={password_} className="space-y-3">
              <div>
                <input
                  className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40"
                  type="text"
                  placeholder="ID de Empleado (ej: IS-101) o Correo"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                />
                <span className="block text-[10px] text-sand-200/40 mt-1 pl-1">
                  Los cajeros y empleados pueden ingresar con su ID de usuario
                </span>
              </div>

              <input
                className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40"
                type="password"
                placeholder="Contraseña"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="submit" disabled={busy} className="btn-light w-full !py-3.5 cursor-pointer">
                {busy ? 'Entrando…' : 'Iniciar sesión'}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgot(true)
                    setForgotEmail(identifier.includes('@') ? identifier : '')
                    setForgotMsg('')
                    setErr('')
                  }}
                  className="text-xs text-sand-200/60 hover:text-sand-100 transition cursor-pointer underline-offset-4 hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </form>
          </>
        )}

        {err && <p className="mt-4 rounded-2xl bg-red-500/15 px-4 py-3 text-sm text-red-200 animate-fade-in">{err}</p>}
        
        <div className="mt-6 pt-4 border-t border-white/10 text-center space-y-1.5">
          <p className="text-xs text-sand-200/60">¿Quieres abrir tu propia tienda o perfumería?</p>
          <Link href="/admin/registro" className="text-xs font-bold text-emerald-400 hover:underline block">
            Registra tu negocio gratis con el Plan Free →
          </Link>
        </div>
      </div>
    </div>
  )
}
