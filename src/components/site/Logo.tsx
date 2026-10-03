import Link from 'next/link'

export function LogoMark({ className = "h-11 w-11", src }: { className?: string; src?: string }) {
  return (
    <img
      src={src || "/logo.png"}
      alt="Logo"
      className={`${className} rounded-full object-contain border border-army-400/30 shadow-md bg-white p-0.5`}
      onError={(e) => {
        ;(e.target as HTMLImageElement).src = '/logo.png'
      }}
    />
  )
}

export function Logo({
  light = false,
  logoUrl,
  name,
}: {
  light?: boolean
  logoUrl?: string | null
  name?: string | null
}) {
  return (
    <Link href="/" className="inline-flex items-center gap-3">
      <LogoMark src={logoUrl || undefined} />
      <span
        className={`font-display text-lg tracking-wider uppercase ${
          light ? 'text-sand-100' : 'text-sand-50'
        }`}
      >
        {name || 'Infinite Smells'}
      </span>
    </Link>
  )
}

export default Logo
