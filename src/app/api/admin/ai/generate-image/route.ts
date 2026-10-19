import { NextResponse } from 'next/server'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export const dynamic = 'force-dynamic'

const SAFE_FONTS = [
  'Cormorant Garamond',
  'Playfair Display',
  'Montserrat',
  'Inter',
  'Poppins',
  'Cinzel',
  'Marcellus',
  'Italiana',
  'Prata',
  'Bodoni Moda',
  'Syne',
  'Plus Jakarta Sans',
  'Outfit',
  'Space Grotesk',
]

function isValidHex(color: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(color)
}

function normalizeFont(suggested: string): string {
  if (!suggested) return 'Playfair Display'
  const trimmed = suggested.trim()
  const found = SAFE_FONTS.find((f) => f.toLowerCase() === trimmed.toLowerCase())
  if (found) return found
  if (trimmed.toLowerCase().includes('serif')) return 'Playfair Display'
  if (trimmed.toLowerCase().includes('garamond')) return 'Cormorant Garamond'
  if (trimmed.toLowerCase().includes('mono')) return 'Space Grotesk'
  return 'Montserrat'
}

// Modelos prohibidos: retirados (404), sin soporte de imagen o de solo voz/audio/aqa
function isForbiddenModel(modelName: string): boolean {
  const n = modelName.toLowerCase()
  return (
    n.includes('gemini-1.5-pro') ||
    (n.includes('gemini-2.5-flash') && !n.includes('image')) ||
    n.includes('gemini-2.5-pro') ||
    n.includes('imagen-3.0') ||
    n.includes('tts') ||
    n.includes('audio') ||
    n.includes('embedding') ||
    n.includes('aqa')
  )
}

// Extraer modelo sugerido por Google en respuestas 404 ("Please update your code to use models/X")
function extractSuggestedModel(errText: string): string | null {
  const match =
    errText.match(/use\s+models\/([a-zA-Z0-9_.-]+)/i) ||
    errText.match(/models\/([a-zA-Z0-9_.-]+)\s+instead/i)
  if (match && match[1]) {
    const candidate = `models/${match[1]}`
    if (!isForbiddenModel(candidate)) {
      return candidate
    }
  }
  return null
}

// Extraer tiempo de espera en respuestas 429 (cuota agotada)
function parseRetryDelay(errJson: any, errText: string): string {
  let seconds = 0

  if (Array.isArray(errJson?.error?.details)) {
    for (const d of errJson.error.details) {
      if (d.retryDelay) {
        const secMatch = String(d.retryDelay).match(/(\d+)/)
        if (secMatch) seconds = parseInt(secMatch[1], 10)
      }
    }
  }

  if (!seconds && errText) {
    const matchSec = errText.match(/retry after\s+(\d+)s/i) || errText.match(/retry in\s+(\d+)s/i)
    if (matchSec) seconds = parseInt(matchSec[1], 10)
    const matchHours = errText.match(/retry after\s+(\d+)\s*h/i) || errText.match(/retry in\s+(\d+)\s*h/i)
    if (matchHours) seconds = parseInt(matchHours[1], 10) * 3600
  }

  if (seconds > 0) {
    const hours = Math.round(seconds / 3600)
    if (hours >= 1) return `~${hours} horas`
    const minutes = Math.max(1, Math.round(seconds / 60))
    return `~${minutes} minutos`
  }

  return '~8 horas'
}

// MODELOS VERIFICADOS EN VIVO (2026-10-19)
// Análisis multimodal: gemini-3.8-flash (acepta visión inlineData y responde correctamente)
// Generación de imágenes: gemini-2.5-flash-image vía generateContent con responseModalities ["TEXT","IMAGE"]
const VERIFIED_VISION_MODEL = 'models/gemini-3.8-flash'
const VERIFIED_IMAGE_MODEL = 'models/gemini-2.5-flash-image'

// Caché en memoria
let cachedContentModel: string | null = null
let cachedImageModel: string | null = null

async function resolveContentModel(apiKey: string): Promise<string> {
  const envModel = process.env.GEMINI_MODEL?.trim()
  if (envModel) {
    return envModel.startsWith('models/') ? envModel : `models/${envModel}`
  }
  return cachedContentModel || VERIFIED_VISION_MODEL
}

async function resolveImageModel(apiKey: string): Promise<string> {
  const envImageModel = process.env.GEMINI_IMAGE_MODEL?.trim()
  if (envImageModel) {
    return envImageModel.startsWith('models/') ? envImageModel : `models/${envImageModel}`
  }
  return cachedImageModel || VERIFIED_IMAGE_MODEL
}

interface ImageGenResponse {
  ok: boolean
  data?: {
    base64: string
    mimeType: string
    imageUrl: string
    prompt: string
  }
  isQuotaExceeded?: boolean
  retryDelayStr?: string
  error?: string
}

// Generación de imágenes con gemini-2.5-flash-image vía generateContent y detección de 429
async function generateSingleImage(
  prompt: string,
  apiKey: string,
  aspectRatio = '1:1',
): Promise<ImageGenResponse> {
  let modelName = await resolveImageModel(apiKey)

  const callModel = async (mName: string): Promise<ImageGenResponse> => {
    const cleanName = mName.startsWith('models/') ? mName : `models/${mName}`
    const url = `https://generativelanguage.googleapis.com/v1beta/${cleanName}:generateContent?key=${apiKey}`

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
          },
        }),
      })

      const errText = !res.ok ? await res.text() : ''
      let errJson: any = null
      if (errText) {
        try {
          errJson = JSON.parse(errText)
        } catch {}
      }

      // MANEJO DE 429 (CUOTA AGOTADA): NO HACER RETRY-LOOP
      if (res.status === 429) {
        const delay = parseRetryDelay(errJson, errText)
        const msg = `Cuota diaria de generación de imágenes agotada, vuelve en ${delay}`
        console.error(`[DISEÑADOR IA 429 QUOTA EXHAUSTED]: ${errJson?.error?.message || errText}`)
        return {
          ok: false,
          isQuotaExceeded: true,
          retryDelayStr: delay,
          error: msg,
        }
      }

      // MANEJO DE 404 CON AUTO-REPARACIÓN
      if (res.status === 404) {
        const detailMsg = errJson?.error?.message || errText
        console.error(`[IMAGEN ${cleanName} FAIL 404]: ${detailMsg}`)
        const suggested = extractSuggestedModel(errText)
        if (suggested && suggested !== cleanName) {
          console.warn(`[DISEÑADOR IA] Auto-reparando modelo de imagen a ${suggested}...`)
          return await callModel(suggested)
        }
        return { ok: false, error: detailMsg }
      }

      if (!res.ok) {
        const detailMsg = errJson?.error?.message || errText
        console.error(`[IMAGEN ${cleanName} FAIL ${res.status}]: ${detailMsg}`)
        return { ok: false, error: detailMsg }
      }

      const data = await res.json()
      const parts = data.candidates?.[0]?.content?.parts || []
      for (const part of parts) {
        const b64 = part.inlineData?.data || part.inline_data?.data
        const mime = part.inlineData?.mimeType || part.inline_data?.mime_type || 'image/png'
        if (b64) {
          cachedImageModel = cleanName
          console.log(`[DISEÑADOR IA] Imagen generada con éxito usando ${cleanName} (200)`)
          return {
            ok: true,
            data: {
              base64: b64,
              mimeType: mime,
              imageUrl: `data:${mime};base64,${b64}`,
              prompt,
            },
          }
        }
      }

      console.error(`[IMAGEN ${cleanName}] Respuesta 200 sin datos de imagen:`, JSON.stringify(data))
      return { ok: false, error: 'Respuesta 200 sin datos de imagen' }
    } catch (e: any) {
      console.error(`[IMAGEN ${cleanName} EXCEPTION]:`, e?.message || String(e))
      return { ok: false, error: e?.message || String(e) }
    }
  }

  // 1er intento con modelo verificado
  const res = await callModel(modelName)
  if (res.ok || res.isQuotaExceeded) {
    return res
  }

  // Si falló por 404 u otro error (distinto a 429), probar candidato secundario de rescate
  const rescueCandidates = ['models/gemini-2.0-flash-exp-image', 'models/gemini-2.0-flash-image'].filter(
    (c) => c !== modelName && !isForbiddenModel(c),
  )

  for (const rescue of rescueCandidates) {
    const rescueRes = await callModel(rescue)
    if (rescueRes.ok || rescueRes.isQuotaExceeded) {
      return rescueRes
    }
  }

  return { ok: false, error: 'No se pudo generar con la IA, intenta de nuevo' }
}

export async function POST(req: Request) {
  try {
    // 1. Verificación estricta: Solo Super-Admin
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Acceso no autorizado. Esta herramienta es exclusiva del Super Administrador.' },
        { status: 403 },
      )
    }

    // 2. Verificar API Key de Gemini
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      console.error('[DISEÑADOR IA ERROR] GEMINI_API_KEY no está configurada en las variables de entorno.')
      return NextResponse.json(
        { error: 'No se pudo generar con la IA, intenta de nuevo' },
        { status: 500 },
      )
    }

    // Detectar si es multipart o json
    let action = 'generate-image'
    let prompt = ''
    let aspectRatio = '1:1'
    let imageBase64 = ''
    let imageMimeType = 'image/jpeg'

    const contentType = req.headers.get('content-type') || ''
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData()
      action = (formData.get('action') as string) || 'analyze-reference'
      prompt = (formData.get('prompt') as string) || ''
      const file = formData.get('file') as File | null
      if (file) {
        const bytes = await file.arrayBuffer()
        imageBase64 = Buffer.from(bytes).toString('base64')
        imageMimeType = file.type || 'image/jpeg'
      }
    } else {
      const body = await req.json()
      action = body.action || (body.imageBase64 ? 'analyze-reference' : 'generate-image')
      prompt = (body.prompt || '').trim()
      aspectRatio = body.aspectRatio || '1:1'
      imageBase64 = body.imageBase64 || ''
      imageMimeType = body.mimeType || 'image/jpeg'
    }

    // =========================================================================
    // FLUJO 1: SUBIR IMAGEN DE REFERENCIA (ANÁLISIS MULTIMODAL CON GEMINI-3.8-FLASH)
    // =========================================================================
    if (action === 'analyze-reference') {
      if (!imageBase64) {
        return NextResponse.json({ error: 'Debes proporcionar una imagen de referencia.' }, { status: 400 })
      }

      // Limpiar y normalizar base64 y mimeType
      const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
      let normMime = (imageMimeType || 'image/jpeg').toLowerCase().trim()
      if (normMime === 'image/jpg') normMime = 'image/jpeg'
      if (!normMime.includes('/')) normMime = `image/${normMime}`

      // Prompt para Gemini Multimodal Visión
      const systemInstruction = `Eres un director de arte y diseñador de marcas de lujo para tiendas y perfumerías de alta gama.
Analiza minuciosamente la imagen de referencia provista y extrae la identidad visual completa para una plantilla de marca:
1. Paleta de colores: exactamente 3 colores dominantes en formato hexadecimal (#RRGGBB):
   - primary_color: color principal dominante (fondo o tono rector de marca)
   - secondary_color: color secundario o de contraste armonioso
   - accent_color: color de acento o realce (ej. dorado, esmeralda, ámbar, bronce, etc.)
2. Tipografía: identifica el estilo tipográfico de la imagen (ej: "serif elegante clásica", "sans-serif gruesa moderna", "display refinada") y sugiere el nombre EXACTO de la fuente equivalente más cercana en Google Fonts.
   OBLIGATORIO: Debe ser una fuente válida de Google Fonts. Elige la más idónea de esta lista: ["Cormorant Garamond", "Playfair Display", "Montserrat", "Inter", "Poppins", "Cinzel", "Marcellus", "Italiana", "Prata", "Bodoni Moda", "Syne", "Plus Jakarta Sans", "Outfit", "Space Grotesk"].
3. Prompts para generar logo y banner inspirados en el estilo, símbolos, texturas y gama de la imagen:
   - logo_prompt: prompt detallado en inglés para generar un logotipo profesional de alta gama en formato cuadrado 1:1, centrado, fondo limpio y estética de lujo.
   - banner_prompt: prompt detallado en inglés para generar un banner panorámico 16:9 de cabecera de tienda online de lujo con la misma atmósfera y estilo visual.

RESPONDE EXCLUSIVAMENTE UN OBJETO JSON VÁLIDO CON ESTA ESTRUCTURA EXACTA (sin backticks, sin markdown, sin explicaciones):
{
  "primary_color": "#HEX",
  "secondary_color": "#HEX",
  "accent_color": "#HEX",
  "font_family": "Nombre Google Font",
  "font_style_description": "descripción breve del estilo",
  "logo_prompt": "prompt en inglés para logo",
  "banner_prompt": "prompt en inglés para banner"
}`

      let contentModel = await resolveContentModel(apiKey)

      const callGenerateContent = async (mName: string): Promise<any> => {
        const cleanName = mName.startsWith('models/') ? mName : `models/${mName}`
        const url = `https://generativelanguage.googleapis.com/v1beta/${cleanName}:generateContent?key=${apiKey}`

        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      inlineData: {
                        mimeType: normMime,
                        data: cleanB64,
                      },
                    },
                    { text: systemInstruction },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: 'application/json',
              },
            }),
          })

          const errText = !res.ok ? await res.text() : ''
          let errJson: any = null
          if (errText) {
            try {
              errJson = JSON.parse(errText)
            } catch {}
          }

          if (!res.ok) {
            const detailMsg = errJson?.error?.message || errText
            console.error(`[GEMINI MULTIMODAL ${cleanName} FAIL ${res.status}]: ${detailMsg}`)

            // Auto-reparación ante 404
            if (res.status === 404) {
              const suggested = extractSuggestedModel(errText)
              if (suggested && suggested !== cleanName) {
                console.warn(`[DISEÑADOR IA] Auto-reparando modelo de análisis a ${suggested}...`)
                return await callGenerateContent(suggested)
              }
            }

            return { ok: false, status: res.status, error: detailMsg }
          }

          const jsonRes = await res.json()
          const rawText = jsonRes.candidates?.[0]?.content?.parts?.[0]?.text
          if (rawText) {
            try {
              const cleanedText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim()
              const jsonMatch = cleanedText.match(/\{[\s\S]*\}/)
              const jsonToParse = jsonMatch ? jsonMatch[0] : cleanedText
              const parsed = JSON.parse(jsonToParse)
              cachedContentModel = cleanName
              console.log(`[DISEÑADOR IA] Análisis multimodal completado con ${cleanName} (200)`)
              return { ok: true, data: parsed }
            } catch (pe: any) {
              console.error(`[GEMINI MULTIMODAL ${cleanName} JSON PARSE ERROR]:`, pe?.message || String(pe), rawText)
              return { ok: false, status: 500, error: 'Error parseando JSON de respuesta' }
            }
          }
          return { ok: false, status: 500, error: 'Respuesta sin contenido generado' }
        } catch (e: any) {
          console.error(`[GEMINI MULTIMODAL ${cleanName} EXCEPTION]:`, e?.message || String(e))
          return { ok: false, status: 500, error: e?.message || String(e) }
        }
      }

      let mmResult = await callGenerateContent(contentModel)

      // Fallback seguro de rescate si el principal diera error
      if (!mmResult.ok && mmResult.status === 404) {
        const fallbacks = ['models/gemini-2.0-flash', 'models/gemini-1.5-flash'].filter((m) => m !== contentModel)
        for (const fb of fallbacks) {
          mmResult = await callGenerateContent(fb)
          if (mmResult.ok) break
        }
      }

      if (!mmResult.ok || !mmResult.data) {
        console.error('[DISEÑADOR IA ERROR] Falló el análisis multimodal de la imagen:', mmResult?.error)
        return NextResponse.json(
          { error: 'No se pudo generar con la IA, intenta de nuevo' },
          { status: 502 },
        )
      }

      const multimodalData = mmResult.data

      // Validar y sanear colores hex
      const primary = isValidHex(multimodalData.primary_color) ? multimodalData.primary_color : '#0d381e'
      const secondary = isValidHex(multimodalData.secondary_color) ? multimodalData.secondary_color : '#1b5e20'
      const accent = isValidHex(multimodalData.accent_color) ? multimodalData.accent_color : '#d4af37'
      const fontFamily = normalizeFont(multimodalData.font_family)
      const fontDesc = multimodalData.font_style_description || 'Tipografía elegante recomendada'

      // Generar Logo y Banner inspirados con gemini-2.5-flash-image
      const logoPrompt =
        multimodalData.logo_prompt ||
        'Luxury minimalist perfume brand logo, clean elegant vector design, gold and emerald, black background'
      const bannerPrompt =
        multimodalData.banner_prompt ||
        'Panoramic luxury perfume store boutique header banner 16:9, ambient cinematic lighting, golden details'

      const [logoRes, bannerRes] = await Promise.all([
        generateSingleImage(logoPrompt, apiKey, '1:1'),
        generateSingleImage(bannerPrompt, apiKey, '16:9'),
      ])

      let quotaMessage: string | undefined = undefined
      if (logoRes.isQuotaExceeded || bannerRes.isQuotaExceeded) {
        const delayStr = logoRes.retryDelayStr || bannerRes.retryDelayStr || '~8 horas'
        quotaMessage = `Cuota diaria de generación de imágenes agotada, vuelve en ${delayStr}`
      }

      return NextResponse.json({
        success: true,
        mode: 'reference_analysis',
        palette: {
          primary,
          secondary,
          accent,
        },
        typography: {
          fontFamily,
          styleDescription: fontDesc,
        },
        logo: logoRes.data || null,
        banner: bannerRes.data || null,
        quotaMessage,
      })
    }

    // =========================================================================
    // FLUJO 2: GENERAR IMAGEN POR TEXTO (CON GEMINI-2.5-FLASH-IMAGE)
    // =========================================================================
    if (!prompt) {
      return NextResponse.json(
        { error: 'Debes proporcionar una descripción o prompt para generar la imagen.' },
        { status: 400 },
      )
    }

    const genResult = await generateSingleImage(prompt, apiKey, aspectRatio)

    if (genResult.isQuotaExceeded) {
      return NextResponse.json(
        { error: genResult.error || 'Cuota diaria de generación de imágenes agotada, vuelve en ~8 horas' },
        { status: 429 },
      )
    }

    if (!genResult.ok || !genResult.data) {
      console.error('[DISEÑADOR IA ERROR] Falló la generación de imagen:', genResult.error)
      return NextResponse.json(
        { error: 'No se pudo generar con la IA, intenta de nuevo' },
        { status: 502 },
      )
    }

    return NextResponse.json({
      success: true,
      imageUrl: genResult.data.imageUrl,
      base64Data: genResult.data.base64,
      mimeType: genResult.data.mimeType,
      prompt,
    })
  } catch (err: any) {
    console.error('[DISEÑADOR IA EXCEPTION]:', err?.message || String(err))
    return NextResponse.json(
      { error: 'No se pudo generar con la IA, intenta de nuevo' },
      { status: 500 },
    )
  }
}
