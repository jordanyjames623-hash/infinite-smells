'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { resolveLoginIdentifierAction } from '@/actions/employees'
import { confirmTenantEmailAction } from '@/actions/saas'
import { checkLoginRateLimitAction } from '@/actions/auth'
import { registrarAuditoria } from '@/lib/audit'
import { CheckCircle2 } from 'lucide-react'

// Acceso EXCLUSIVO del personal. Esta página no está enlazada desde el sitio público.
export default function LoginPage() {
  const supabase = getSupabase()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // Modo confirmación de correo electrónico pendiente
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpBusy, setOtpBusy] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendMsg, setResendMsg] = useState('')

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

  async function password_(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)

    try {
      const rateRes = await checkLoginRateLimitAction()
      if (!rateRes.success) {
        setBusy(false)
        return setErr(rateRes.error || 'Demasiados intentos de acceso. Espera un minuto.')
      }

      let loginEmail = identifier.trim()

      // Si el usuario ingresó un ID único de empleado (sin '@', ej: IS-101)
      if (!loginEmail.includes('@')) {
        try {
          const res = await resolveLoginIdentifierAction(loginEmail)
          if (!res.success || !res.email) {
            setBusy(false)
            fetch('/api/security/report', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ kind: 'failed_login', identifier: loginEmail }),
              keepalive: true,
            }).catch(() => {})
            return setErr('Credenciales inválidas')
          }
          loginEmail = res.email
        } catch {
          setBusy(false)
          fetch('/api/security/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'failed_login', identifier: loginEmail }),
            keepalive: true,
          }).catch(() => {})
          return setErr('Credenciales inválidas')
        }
      }

      const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password })
      if (error) {
        setBusy(false)
        const msg = error.message.toLowerCase()
        if (
          msg.includes('rate limit') ||
          msg.includes('over_request_rate_limit') ||
          (error as unknown as { status?: number })?.status === 429
        ) {
          fetch('/api/security/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'rate_limited', identifier: loginEmail }),
            keepalive: true,
          }).catch(() => {})
          return setErr('Demasiados intentos, espera 15 minutos o desbloquea la IP en el panel de Supabase.')
        }
        if (
          msg.includes('email not confirmed') ||
          msg.includes('not confirmed')
        ) {
          setUnconfirmedEmail(loginEmail)
          return setErr('Tu correo no ha sido verificado aún. Ingresa el código de 6 dígitos enviado a tu correo:')
        }
        fetch('/api/security/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'failed_login', identifier: loginEmail }),
          keepalive: true,
        }).catch(() => {})
        return setErr('Credenciales inválidas')
      }

      try {
        await registrarAuditoria({
          modulo: 'seguridad',
          accion: 'login admin',
          detalle: { email: loginEmail },
        })
      } catch {}

      window.location.href = '/admin'
    } catch {
      fetch('/api/security/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'failed_login', identifier }),
        keepalive: true,
      }).catch(() => {})
      setErr('Credenciales inválidas')
    } finally {
      setBusy(false)
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setOtpBusy(true)
    try {
      let verifyRes = await supabase.auth.verifyOtp({
        email: unconfirmedEmail,
        token: otpCode.trim(),
        type: 'signup',
      })
      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: unconfirmedEmail,
          token: otpCode.trim(),
          type: 'email',
        })
      }
      if (verifyRes.error) {
        setOtpBusy(false)
        return setErr('Código incorrecto o expirado. Revisa tu correo.')
      }

      await confirmTenantEmailAction(unconfirmedEmail, verifyRes.data?.user?.id)
      router.replace('/admin')
    } catch {
      setOtpBusy(false)
      setErr('Error al verificar código.')
    }
  }

  async function handleResendOtp() {
    if (resendBusy) return
    setResendBusy(true)
    setResendMsg('')
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: unconfirmedEmail,
      })
      if (error) {
        setErr(error.message)
      } else {
        setResendMsg('¡Nuevo código enviado a tu correo!')
      }
    } catch {
      setErr('Error al reenviar código.')
    } finally {
      setResendBusy(false)
    }
  }

  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setForgotMsg('')

    const emailToReset = forgotEmail.trim().toLowerCase()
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
        const msg = error.message.toLowerCase()
        if (msg.includes('rate limit') || msg.includes('security')) {
          setErr(
            'Límite de correos alcanzado por seguridad de Supabase. Espera unos minutos o contacta al Administrador de la plataforma.',
          )
        } else if (msg.includes('error sending recovery email') || msg.includes('recovery email')) {
          setErr(
            'No se pudo enviar el correo de recuperación. El servicio de correo de Supabase ha alcanzado su cuota horaria o requiere configurar el servidor SMTP en el panel de Supabase (Authentication > Providers > Email). Si tienes acceso a Supabase, puedes asignar una nueva clave directamente desde Authentication > Users.',
          )
        } else {
          setErr(error.message)
        }
        return
      }

      setForgotMsg(
        `Si el correo "${emailToReset}" está registrado, te hemos enviado un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada y la carpeta de Correo no deseado / Spam.`,
      )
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
          {unconfirmedEmail
            ? 'Confirma tu correo'
            : isForgot
            ? 'Recuperar Contraseña'
            : 'Acceso del personal'}
        </h1>
        <p className="mt-2 text-sm text-sand-200/65">
          {unconfirmedEmail
            ? 'Ingresa el código de 6 dígitos que enviamos a tu bandeja de entrada.'
            : isForgot
            ? 'Ingresa tu correo para recibir un enlace de restablecimiento.'
            : 'Solo para el equipo autorizado de Infinite Platform.'}
        </p>

        {isResetSuccess && !isForgot && (
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-3.5 text-xs text-emerald-200 animate-fade-in">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
            <span>Contraseña actualizada correctamente. Inicia sesión con tus nuevos datos.</span>
          </div>
        )}

        {unconfirmedEmail ? (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4 animate-fade-in">
            <div className="text-center space-y-1">
              <span className="text-xs text-sand-200/70">Código de 6 dígitos enviado a:</span>
              <strong className="block text-emerald-300 font-mono text-sm break-all">{unconfirmedEmail}</strong>
            </div>

            {resendMsg && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-center text-xs text-emerald-300">{resendMsg}</p>
            )}

            <input
              type="text"
              required
              maxLength={8}
              autoFocus
              placeholder="123456"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9a-zA-Z]/g, '').toUpperCase())}
              className="field !border-emerald-500/40 !bg-black/60 text-center font-mono text-2xl font-bold tracking-[0.3em] !text-emerald-300"
            />

            <button type="submit" disabled={otpBusy || otpCode.trim().length < 6} className="btn-light w-full !py-3.5 cursor-pointer">
              {otpBusy ? 'Verificando…' : 'Confirmar Código y Entrar'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1 text-sand-200/60">
              <button type="button" onClick={handleResendOtp} disabled={resendBusy} className="hover:text-emerald-300 transition cursor-pointer">
                {resendBusy ? 'Reenviando…' : 'Reenviar código'}
              </button>
              <button type="button" onClick={() => { setUnconfirmedEmail(''); setErr(''); }} className="hover:text-white transition cursor-pointer">
                Volver
              </button>
            </div>
          </form>
        ) : isForgot ? (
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
          <form onSubmit={password_} className="mt-6 space-y-3">
            <div>
              <input
                className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40"
                type="text"
                placeholder="ID de Empleado (ej: IS-101) o Correo"
                autoComplete="username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value)
                  if (err) setErr('')
                }}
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
              onChange={(e) => {
                setPassword(e.target.value)
                if (err) setErr('')
              }}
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
