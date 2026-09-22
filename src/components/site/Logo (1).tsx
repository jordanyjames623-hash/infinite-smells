'use client'

import React from 'react'

export function LogoMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src="/logo.png"
      alt="Infinite Smells"
      width={80}
      height={80}
      className={`rounded-full object-cover border border-amber-900/30 shadow-sm shrink-0 aspect-square ${className}`}
    />
  )
}

export function Logo({ light = false, className = '' }: { light?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <LogoMark className="h-10 w-10" />
      <span
        className={`whitespace-nowrap font-serif text-lg font-bold tracking-widest sm:text-xl ${
          light ? 'text-sand-50' : 'text-army-950'
        }`}
      >
        INFINITE SMELLS
      </span>
    </span>
  )
}

export default Logo
