import Link from 'next/link'

export function LogoMark({ className = "h-11 w-11", src }: { className?: string; src?: string }) {
  return (
    <img
      src={src || "/logo.png"}
      alt="Infinite Smells"
      className={`${className} rounded-full object-cover border border-army-400/30 shadow-md`}
    />
  )
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-3">
      <LogoMark />
      <span
        className={`font-display text-lg tracking-wider uppercase ${
          light ? 'text-sand-100' : 'text-sand-50'
        }`}
      >
        Infinite Smells
      </span>
    </Link>
  )
}

export default Logo
