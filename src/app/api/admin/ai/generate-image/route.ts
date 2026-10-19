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
  // Si no está en la lista segura, fallback a la más compatible
  if (trimmed.toLowerCase().includes('serif')) return 'Playfair Display'
  if (trimmed.toLowerCase().includes('garamond')) return 'Cormorant Garamond'
  if (trimmed.toLowerCase().includes('mono')) return 'Space Grotesk'
  return 'Montserrat'
}

async function generateSingleImage(prompt: string, aspectRatio: string, apiKey: string) {
  const candidateModels = ['imagen-3.0-generate-002', 'imagen-3.0-generate-001']

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${apiKey}`
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio,
            outputMimeType: 'image/jpeg',
          },
        }),
      })

      if (res.ok) {
        const data = await res.json()
        const b64 = data.predictions?.[0]?.bytesBase64Encoded
        const mime = data.predictions?.[0]?.mimeType || 'image/jpeg'
        if (b64) {
          return {
            base64: b64,
            mimeType: mime,
            imageUrl: `data:${mime};base64,${b64}`,
            prompt,
          }
        }
      }
    } catch (err) {
      console.warn(`[IMAGEN ${model} FAIL]`, err)
    }
  }
  return null
}

export async function POST(req: Request) {
  try {
    // 1. Verificación estricta: Solo Super-Admin
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized || !auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Acceso no autorizado. Esta herramienta es exclusiva del Super Administrador.' },
        { status: 403 }
      )
    }

    // 2. Verificar API Key de Gemini
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY no está configurada en las variables de entorno del servidor. Por favor agrégala en Vercel o en tu .env.local.',
        },
        { status: 500 }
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

    // FLUJO 5.1: SUBIR IMAGEN DE REFERENCIA (ANÁLISIS MULTIMODAL + EXTRACCIÓN DE PLANTILLA)
    if (action === 'analyze-reference') {
      if (!imageBase64) {
        return NextResponse.json({ error: 'Debes proporcionar una imagen de referencia.' }, { status: 400 })
      }

      // Limpiar base64 si incluye prefijo data:
      const cleanB64 = imageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '')

      // Prompt para Gemini Multimodal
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

      const multimodalModels = ['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-1.5-pro']
      let multimodalData: any = null
      let mmError = ''

      for (const m of multimodalModels) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: systemInstruction },
                    {
                      inline_data: {
                        mime_type: imageMimeType,
                        data: cleanB64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.3,
                responseMimeType: 'application/json',
              },
            }),
          })

          if (res.ok) {
            const jsonRes = await res.json()
            const rawText = jsonRes.candidates?.[0]?.content?.parts?.[0]?.text
            if (rawText) {
              const cleanedText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim()
              multimodalData = JSON.parse(cleanedText)
              break
            }
          } else {
            mmError = await res.text()
            console.warn(`[GEMINI MULTIMODAL ${m} FAIL]`, res.status, mmError)
          }
        } catch (e: any) {
          mmError = e.message || String(e)
          console.warn(`[GEMINI MULTIMODAL ${m} EXCEPTION]`, e)
        }
      }

      if (!multimodalData) {
        return NextResponse.json(
          { error: `No se pudo analizar la imagen con Gemini: ${mmError || 'Respuesta vacía'}` },
          { status: 502 }
        )
      }

      // Validar y sanear colores hex
      const primary = isValidHex(multimodalData.primary_color) ? multimodalData.primary_color : '#0d381e'
      const secondary = isValidHex(multimodalData.secondary_color) ? multimodalData.secondary_color : '#1b5e20'
      const accent = isValidHex(multimodalData.accent_color) ? multimodalData.accent_color : '#d4af37'
      const fontFamily = normalizeFont(multimodalData.font_family)
      const fontDesc = multimodalData.font_style_description || 'Tipografía elegante recomendada'

      // Generar Logo y Banner con Imagen 3.0 inspirados en la referencia
      const logoPrompt = multimodalData.logo_prompt || 'Luxury minimalist perfume brand logo, clean elegant vector design, gold and emerald, black background'
      const bannerPrompt = multimodalData.banner_prompt || 'Panoramic luxury perfume store boutique header banner 16:9, ambient cinematic lighting, golden details'

      const [generatedLogo, generatedBanner] = await Promise.all([
        generateSingleImage(logoPrompt, '1:1', apiKey),
        generateSingleImage(bannerPrompt, '16:9', apiKey),
      ])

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
        logo: generatedLogo,
        banner: generatedBanner,
      })
    }

    // FLUJO ESTÁNDAR: GENERAR IMAGEN POR TEXTO
    if (!prompt) {
      return NextResponse.json({ error: 'Debes proporcionar una descripción o prompt para generar la imagen.' }, { status: 400 })
    }

    const generated = await generateSingleImage(prompt, aspectRatio, apiKey)

    if (!generated) {
      return NextResponse.json(
        { error: 'No se pudo generar la imagen con la API de Gemini Imagen.' },
        { status: 502 }
      )
    }

    return NextResponse.json({
      success: true,
      imageUrl: generated.imageUrl,
      base64Data: generated.base64,
      mimeType: generated.mimeType,
      prompt,
    })
  } catch (err: any) {
    console.error('[GENERATE IMAGE API EXCEPTION]', err)
    return NextResponse.json(
      { error: err?.message || 'Error interno al procesar generación de imagen.' },
      { status: 500 }
    )
  }
}
