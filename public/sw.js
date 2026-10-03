// ==============================================================================
// INFINITE PLATFORM — SERVICE WORKER PWA SEGURO
// Estrategia: Network-First para APIs y Supabase (Cero fuga de datos empresariales)
// Stale-While-Revalidate para recursos estáticos del catálogo y app shell
// ==============================================================================

const CACHE_NAME = 'infinite-cache-v1'
const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/logo.png',
]

// 1. Instalación del Service Worker
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[PWA SW] Precache inicial parcial:', err)
      })
    })
  )
  self.skipWaiting()
})

// 2. Activación y limpieza de versiones antiguas de caché
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    })
  )
  self.clients.claim()
})

// 3. Intercepción de peticiones (Fetch)
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // A. EXCLUSIONES ESTRICTAS DE SEGURIDAD (Nunca cachear en service worker):
  // - Peticiones a Supabase (auth, rest, graphql, storage)
  // - Rutas de administración privada (/admin, /super-admin)
  // - Endpoints API y Server Actions (POST, PUT, DELETE, PATCH)
  // - Rutas dinámicas de autenticación y checkout
  if (
    request.method !== 'GET' ||
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/super-admin') ||
    url.pathname.includes('/auth') ||
    url.pathname.includes('callback') ||
    url.searchParams.has('checkout')
  ) {
    // Pasar directo a la red sin interceptar
    return
  }

  // B. Recursos Estáticos de Next.js (_next/static, fuentes, imágenes locales)
  if (
    url.pathname.startsWith('/_next/static') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.woff2')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
      })
    )
    return
  }

  // C. Páginas de navegación pública del catálogo: Network-First con fallback en caché
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
        }
        return networkResponse
      })
      .catch(async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        // Si no hay red y no está en caché, servir la página principal precacheada
        return caches.match('/')
      })
  )
})
