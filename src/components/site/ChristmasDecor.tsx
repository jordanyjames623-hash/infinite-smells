'use client'

import { useEffect, useMemo, useState } from 'react'

// ---------------------------------------------------------------------------
// Decoración de Navidad (temporal).
// Guirnalda colgando a ras de la píldora del Header + nieve cayendo por toda
// la página + botón para apagar la nieve. TODO el código navideño vive en
// este archivo: para quitar la Navidad basta revertir el PR que lo montó (o
// fusionar la rama pre-navidad-2026). No toca precios, stock, carrito,
// checkout ni ninguna lógica de negocio.
// ---------------------------------------------------------------------------

const SNOW_KEY = 'is-christmas-snow'

// PRNG determinista: el servidor y el cliente generan exactamente los mismos
// copos, sin mismatch de hidratación.
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Flake = {
  left: number
  size: number
  fall: number
  delay: number
  sway: number
  spin: number
  reverse: boolean
  opacity: number
}

function buildFlakes(count: number): Flake[] {
  const rand = mulberry32(20261225)
  return Array.from({ length: count }, () => ({
    left: rand() * 100,
    size: 10 + rand() * 18,
    fall: 14 + rand() * 14,
    delay: -rand() * 28,
    sway: 3 + rand() * 3.5,
    spin: 6 + rand() * 9,
    reverse: rand() > 0.5,
    opacity: 0.55 + rand() * 0.45,
  }))
}

// Copo clásico blanco de 6 brazos simétricos con ramitas.
function Snowflake({ size }: { size: number }) {
  const arm = (
    <g>
      <line x1="50" y1="50" x2="50" y2="10" />
      <line x1="50" y1="34" x2="38" y2="22" />
      <line x1="50" y1="34" x2="62" y2="22" />
      <line x1="50" y1="22" x2="41" y2="13" />
      <line x1="50" y1="22" x2="59" y2="13" />
    </g>
  )
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      stroke="#ffffff"
      strokeWidth={5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <g key={deg} transform={`rotate(${deg} 50 50)`}>
          {arm}
        </g>
      ))}
      <circle cx="50" cy="50" r="5" fill="#ffffff" stroke="none" />
    </svg>
  )
}

// Flor de pascua (poinsettia) de 6 pétalos puntiagudos.
function Poinsettia({ x, y, scale, gold }: { x: number; y: number; scale: number; gold?: boolean }) {
  const petal = gold ? '#f59e0b' : '#dc2626'
  const inner = gold ? '#fbbf24' : '#ef4444'
  const petalPath = 'M0 2 C 10 -14, 11 -34, 0 -52 C -11 -34, -10 -14, 0 2 Z'
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path key={deg} d={petalPath} fill={petal} transform={`rotate(${deg})`} />
      ))}
      {[30, 90, 150, 210, 270, 330].map((deg) => (
        <path key={deg} d={petalPath} fill={inner} transform={`rotate(${deg}) scale(0.62)`} />
      ))}
      <circle r="6.5" fill="#fde68a" />
      <circle cx="0" cy="-3" r="1.6" fill="#b45309" />
      <circle cx="3" cy="2" r="1.6" fill="#b45309" />
      <circle cx="-3" cy="2" r="1.6" fill="#b45309" />
    </g>
  )
}

function Pinecone({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse rx="12" ry="17" fill="#78350f" />
      <path d="M-10 -6 Q0 0 10 -6 M-11 2 Q0 8 11 2 M-10 9 Q0 14 10 9" stroke="#451a03" strokeWidth="1.6" fill="none" />
      <path d="M0 -17 L0 17" stroke="#451a03" strokeWidth="1.4" />
    </g>
  )
}

function CandyCane({ x, y, flip }: { x: number; y: number; flip?: boolean }) {
  const d = 'M0 0 L0 34 A14 14 0 1 1 -28 34'
  return (
    <g transform={`translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}`}>
      <path d={d} fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#dc2626" strokeWidth="9" strokeLinecap="butt" strokeDasharray="7 8" />
    </g>
  )
}

function Holly({ x, y, flip }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}`}>
      <path d="M0 0 C 10 -8, 26 -8, 34 0 C 26 8, 10 8, 0 0 Z" fill="#15803d" transform="rotate(-24)" />
      <path d="M0 0 C 10 -8, 26 -8, 34 0 C 26 8, 10 8, 0 0 Z" fill="#166534" transform="rotate(18) translate(2 6)" />
      <circle cx="30" cy="2" r="5" fill="#dc2626" />
      <circle cx="39" cy="8" r="4.5" fill="#dc2626" />
      <circle cx="29" cy="11" r="4" fill="#b91c1c" />
    </g>
  )
}

function JingleBell({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="11" fill="#fbbf24" stroke="#b45309" strokeWidth="1.5" />
      <circle cx="0" cy="-12" r="2.5" fill="none" stroke="#b45309" strokeWidth="1.5" />
      <line x1="-7" y1="3" x2="7" y2="3" stroke="#92400e" strokeWidth="2" />
      <circle cx="-4" cy="-4" r="2.5" fill="#fff7cc" opacity="0.9" />
    </g>
  )
}

export function ChristmasDecor() {
  const [mounted, setMounted] = useState(false)
  const [snowOn, setSnowOn] = useState(true)
  const [shrunk, setShrunk] = useState(false)
  const flakes = useMemo(() => buildFlakes(26), [])

  useEffect(() => {
    setMounted(true)
    try {
      const stored = window.localStorage.getItem(SNOW_KEY)
      if (stored !== null) {
        setSnowOn(stored === '1')
      } else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setSnowOn(false)
      }
    } catch {
      // Sin acceso a localStorage: la nieve queda encendida.
    }
  }, [])

  useEffect(() => {
    let ticking = false
    const onScroll = () => {
      if (ticking) return
      ticking = true
      window.requestAnimationFrame(() => {
        setShrunk(window.scrollY > 170)
        ticking = false
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  function toggleSnow() {
    setSnowOn((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SNOW_KEY, next ? '1' : '0')
      } catch {
        // Sin acceso a localStorage: el cambio solo dura esta visita.
      }
      return next
    })
  }

  return (
    <>
      <style>{`
        @keyframes is-xmas-fall { from { transform: translateY(-12vh); } to { transform: translateY(112vh); } }
        @keyframes is-xmas-sway { from { transform: translateX(-16px); } to { transform: translateX(16px); } }
        @keyframes is-xmas-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes is-xmas-bell { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }
        .is-xmas-bell { animation: is-xmas-bell 2.8s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: 50% 0%; }
        @media (prefers-reduced-motion: reduce) { .is-xmas-bell { animation: none; } }
      `}</style>

      {/* Guirnalda: mismo ancho que la píldora del Header (max-w-6xl), con el
          pino superior metido detrás del borde inferior de la barra (tuck de
          14px) para que quede a ras y unida, sin hueco y sin sobresalir. Al
          bajar se encoge solo en vertical (scaleY), nunca se despega ni se
          angosta. Los adornos de los extremos van hacia adentro para que no
          los recorten las esquinas redondeadas de la píldora (pasa en móvil
          y en escritorio). En móvil (<640px) el SVG tiene alto fijo de 56px
          y preserveAspectRatio slice: se recorta el centro (campana, pascuas,
          bastones) y la guirnalda se ve completa y legible en vez de una
          franja fina; en escritorio (≥640px) el alto es automático y no se
          recorta nada. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="mx-auto max-w-6xl">
          <div
            style={{
              marginTop: 46,
              transform: shrunk ? 'scaleY(0.55)' : 'scaleY(1)',
              transformOrigin: 'top center',
              transition: 'transform 300ms ease',
            }}
          >
            <svg viewBox="0 0 1200 104" preserveAspectRatio="xMidYMid slice" className="block h-14 w-full sm:h-auto">
              <defs>
                <g id="xmas-sprig" stroke="#166534" strokeWidth="2.6" strokeLinecap="round" fill="none">
                  <path d="M20 1 L20 33" stroke="#14532d" strokeWidth="3" />
                  <path d="M20 9 L7 2 M20 9 L33 2 M20 16 L5 10 M20 16 L35 10 M20 23 L8 19 M20 23 L32 19 M20 30 L11 27 M20 30 L29 27" />
                </g>
              </defs>

              {/* Banda de pino superior */}
              <path d="M0 8 Q300 2 600 9 T1200 8 L1200 30 Q900 38 600 31 T0 30 Z" fill="#14532d" />
              {[72, 105, 180, 255, 330, 405, 480, 555, 630, 705, 780, 855, 930, 1005, 1080, 1128].map((x, i) => (
                <use
                  key={x}
                  href="#xmas-sprig"
                  transform={`translate(${x} 4) rotate(${i % 2 === 0 ? -14 : 14}) scale(${0.85 + (i % 3) * 0.12})`}
                />
              ))}

              {/* Bayas sobre la banda */}
              <circle cx="250" cy="16" r="4" fill="#dc2626" />
              <circle cx="700" cy="12" r="4" fill="#dc2626" />
              <circle cx="950" cy="16" r="4" fill="#dc2626" />
              <circle cx="108" cy="20" r="3.5" fill="#dc2626" />
              <circle cx="1092" cy="20" r="3.5" fill="#dc2626" />

              {/* Flores de pascua */}
              <Poinsettia x={168} y={42} scale={0.42} />
              <Poinsettia x={340} y={50} scale={0.62} />
              <Poinsettia x={600} y={44} scale={0.58} gold />
              <Poinsettia x={860} y={50} scale={0.62} />
              <Poinsettia x={1032} y={42} scale={0.42} />

              {/* Bastones de caramelo */}
              <CandyCane x={455} y={22} />
              <CandyCane x={770} y={22} flip />

              {/* Piñas */}
              <Pinecone x={218} y={64} scale={0.9} />
              <Pinecone x={982} y={64} scale={0.9} />

              {/* Cintas rojas rizadas en los extremos */}
              <path
                d="M0 0 C 22 2, 34 16, 22 28 C 13 37, -2 32, 4 20"
                stroke="#dc2626"
                strokeWidth="6"
                fill="none"
                strokeLinecap="round"
                transform="translate(96 26)"
              />
              <path
                d="M0 0 C 22 2, 34 16, 22 28 C 13 37, -2 32, 4 20"
                stroke="#dc2626"
                strokeWidth="6"
                fill="none"
                strokeLinecap="round"
                transform="translate(1104 26) scale(-1 1)"
              />

              {/* Acebo con bayas */}
              <Holly x={545} y={62} />
              <Holly x={655} y={62} flip />

              {/* Cascabeles dorados */}
              <JingleBell x={516} y={76} />
              <JingleBell x={684} y={76} />

              {/* Campana dorada central (se balancea) */}
              <g className="is-xmas-bell">
                <line x1="600" y1="30" x2="600" y2="46" stroke="#b45309" strokeWidth="2.5" />
                <path
                  d="M576 82 C576 60 585 44 600 44 C615 44 624 60 624 82 L628 88 L572 88 Z"
                  fill="#f59e0b"
                  stroke="#b45309"
                  strokeWidth="2"
                />
                <line x1="574" y1="76" x2="626" y2="76" stroke="#b45309" strokeWidth="2" />
                <circle cx="600" cy="92" r="4" fill="#92400e" />
                <ellipse cx="591" cy="58" rx="4" ry="8" fill="#fde68a" opacity="0.8" transform="rotate(-15 591 58)" />
              </g>

              {/* Adorno dorado ondulado bajo la campana */}
              <path
                d="M548 100 C 566 94, 584 101, 600 97 C 616 101, 634 94, 652 100"
                stroke="#d4af37"
                strokeWidth="2.5"
                fill="none"
                strokeLinecap="round"
              />
              <circle cx="546" cy="100" r="2.5" fill="#d4af37" />
              <circle cx="654" cy="100" r="2.5" fill="#d4af37" />
            </svg>
          </div>
        </div>
      </div>

      {/* Nieve: copos de 6 brazos cayendo y girando 360° */}
      {mounted && snowOn && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
          {flakes.map((f, i) => (
            <div
              key={i}
              className="absolute"
              style={{ left: `${f.left}%`, top: 0, animation: `is-xmas-fall ${f.fall}s linear ${f.delay}s infinite` }}
            >
              <div style={{ animation: `is-xmas-sway ${f.sway}s ease-in-out ${f.delay}s infinite alternate` }}>
                <div
                  style={{
                    animation: `is-xmas-spin ${f.spin}s linear infinite ${f.reverse ? 'reverse' : 'normal'}`,
                    opacity: f.opacity,
                  }}
                >
                  <Snowflake size={f.size} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Botón para apagar/encender la nieve */}
      <button
        type="button"
        onClick={toggleSnow}
        aria-pressed={snowOn}
        className="fixed bottom-4 right-4 z-50 rounded-full border border-white/25 bg-black/60 px-3.5 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur transition hover:bg-black/75 active:scale-95"
      >
        Nieve: {snowOn ? 'sí' : 'no'}
      </button>
    </>
  )
}
