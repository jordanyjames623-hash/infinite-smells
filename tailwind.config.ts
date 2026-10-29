import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        army: {
          50: '#f3f5ec',
          100: '#e5e9d3',
          200: '#cbd3a8',
          300: '#a9b578',
          400: '#8a9a54',
          500: '#6f7f3f',
          600: '#566331',
          700: '#434d29',
          800: '#363e24',
          900: '#2a301f',
          950: '#161a0f',
        },
        sand: {
          50: '#faf7f0',
          100: '#f4efe3',
          200: '#e9e0cb',
          300: '#d9ccad',
          400: '#c4b088',
        },
        ink: '#0c0e08',
      },
      fontFamily: {
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        sora: ['var(--font-sora)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 10px 40px rgba(22,26,15,0.14), inset 0 1px 0 rgba(255,255,255,0.45)',
        lift: '0 18px 50px rgba(22,26,15,0.18)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'sheet-in': {
          '0%': { opacity: '0', transform: 'translateY(22px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        drift: {
          '0%, 100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(0,-18px,0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up .8s cubic-bezier(.22,1,.36,1) both',
        'fade-in': 'fade-in .5s ease both',
        'sheet-in': 'sheet-in .45s cubic-bezier(.22,1,.36,1) both',
        drift: 'drift 12s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}

export default config
