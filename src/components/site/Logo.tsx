'use client'

import React from 'react'
import Link from 'next/link'

export function LogoMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src="/logo.png"
      alt="Infinite Smells"
      className={`rounded-full object-cover border border-amber-900/40 ${className}`}
    />
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link href="/" className={`flex items-center gap-3 ${className}`}>
      <LogoMark className="h-10 w-10" />
      <span className="font-serif text-lg font-bold tracking-widest text-amber-100 hidden sm:inline-block">
        INFINITE SMELLS
      </span>
    </Link>
  )
}

export default Logo
