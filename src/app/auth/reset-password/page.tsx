'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { Lock, ArrowRight, CheckCircle2 } from 'lucide-react'

export default function ResetPasswordPage() {
  const router = useRouter()
  const supabase = getSupabase()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErr('')

    if (password.length < 6) {
      setErr('La contraseña debe tener al menos 6 caracteres.')
      return
    }

    if (password !== confirmPassword) {
      setErr('Las contraseñas no coinciden.')
      return
    }

    setBusy(true)

    try {
      const { error } = await supabase.auth.updateUser({ password })

      if (error) {
        setErr(error.message || 'No se pudo actualizar la contraseña.')
        setBusy(false)
        return
      }

      setSuccess(true)
      setTimeout(() => {
        router.push('/admin/login?reset=success')
      }, 1200)
    } catch {
      setErr('Ocurrió un error inesperado al actualizar tu contraseña.')
      setBusy(false)
    }
  }

  return (
    <div className="relative isolate grid min-h-screen place-items-center overflow-hidden bg-ink p-6 text-sand-50">
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="absolute -left-24 top-0 h-96 w-96 rounded-full bg-army-700/50 blur-[100px]" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-sand-300/15 blur-[100px]" />
      </div>

      <div className="glass-dark w-full max-w-md animate-sheet-in rounded-[36px] p-8 text-sand-50 sm:p-10 space-y-6">
        <div className="text-center">
          <LogoMark className="mx-auto h-8 w-14 text-sand-200" />
          <h1 className="mt-5 font-display text-3xl font-semibold">Nueva Contraseña</h1>
          <p className="mt-2 text-xs text-sand-200/65">
            Ingresa tu nueva clave de acceso para tu cuenta.
          </p>
        </div>

        {success ? (
          <div className="text-center space-y-3 py-4 animate-fade-in">
            <CheckCircle2 size={44} className="text-emerald-400 mx-auto" />
            <h3 className="font-display text-lg font-bold text-sand-50">¡Contraseña actualizada!</h3>
            <p className="text-xs text-sand-200/70">
              Redirigiéndote al inicio de sesión...
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {err && (
              <p className="rounded-2xl bg-red-500/15 px-4 py-3 text-xs text-red-200 animate-fade-in">
                {err}
              </p>
            )}

            <div>
              <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                Nueva Contraseña
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                <input
                  className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40 pl-10"
                  type="password"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                Confirmar Contraseña
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                <input
                  className="field !border-white/10 !bg-white/10 !text-white placeholder:!text-white/40 pl-10"
                  type="password"
                  placeholder="Repite la contraseña"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-light w-full !py-3.5 flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <span>{busy ? 'Actualizando…' : 'Guardar y Continuar'}</span>
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>
        )}

        <div className="border-t border-white/10 pt-4 text-center">
          <Link href="/admin/login" className="text-xs text-sand-200/60 hover:text-sand-100 transition">
            ← Volver al inicio de sesión
          </Link>
        </div>
      </div>
    </div>
  )
}
