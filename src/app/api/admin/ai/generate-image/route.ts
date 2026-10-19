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

interface GeminiModelInfo {
  name: string
  displayName?: string
  description?: string
  supportedGenerationMethods?: string[]
}

// Caché en memoria para modelos disponibles
let cachedContentModel: string | null = null
let cachedContentModelExpiry = 0

let cachedImageModel: string | null = null
let cachedImageModelExpiry = 0

let cachedAllModels: GeminiModelInfo[] | null = null
let cachedAllModelsExpiry = 0

async function fetchAvailableModels(apiKey: string, forceRefresh = false): Promise<GeminiModelInfo[]> {
  const now = Date.now()
  if (!forceRefresh && cachedAllModels && now < cachedAllModelsExpiry) {
    return cachedAllModels
  }

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`)
    if (!res.ok) {
      const errText = await res.text()
      console.error('[GEMINI LIST_MODELS ERROR]', res.status, errText)
      return cachedAllModels || []
    }
    const data = await res.json()
    const list: GeminiModelInfo[] = Array.isArray(data.models) ? data.models : []
    cachedAllModels = list
    cachedAllModelsExpiry = now + 1000 * 60 * 30 // 30 minutos de caché
    return list
  } catch (err) {
    console.error('[GEMINI LIST_MODELS EXCEPTION]', err)
    return cachedAllModels || []
  }
}

async function resolveContentModel(apiKey: string, forceRefresh = false): Promise<string> {
  // 1. Override mediante variable de entorno
  const envModel = process.env.GEMINI_MODEL?.trim()
  if (envModel) {
    return envModel.startsWith('models/') ? envModel : `models/${envModel}`
  }

  const now = Date.now()
  if (!forceRefresh && cachedContentModel && now < cachedContentModelExpiry) {
    return cachedContentModel
  }

  const models = await fetchAvailableModels(apiKey, forceRefresh)

  // Filtrar modelos que soporten generateContent y visión multimodal (excluyendo embeddings, aqa, etc.)
  const eligible = models.filter(
    (m) =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      !m.name.toLowerCase().includes('embedding') &&
      !m.name.toLowerCase().includes('aqa') &&
      !m.name.toLowerCase().includes('imagen')
  )

  // Priorizar familia "flash" multimodal con visión (gemini-2.5-flash, gemini-2.0-flash, gemini-1.5-flash)
  const flashPriority = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-flash-8b']
  let chosen = eligible.find((m) => {
    const n = m.name.toLowerCase()
    return flashPriority.some((p) => n.includes(p)) && !n.includes('thinking')
  })

  if (!chosen) {
    chosen = eligible.find((m) => m.name.toLowerCase().includes('flash') && !m.name.toLowerCase().includes('thinking'))
  }

  if (!chosen) {
    chosen = eligible.find((m) => m.name.toLowerCase().includes('gemini') && !m.name.toLowerCase().includes('embedding'))
  }

  if (chosen) {
    cachedContentModel = chosen.name.startsWith('models/') ? chosen.name : `models/${chosen.name}`
    cachedContentModelExpiry = now + 1000 * 60 * 30
    return cachedContentModel
  }

  // Fallback seguro a modelo multimodal flash
  return 'models/gemini-2.0-flash'
}

async function resolveImageModel(apiKey: string, forceRefresh = false): Promise<string> {
  // 1. Override mediante variable de entorno
  const envImageModel = process.env.GEMINI_IMAGE_MODEL?.trim()
  if (envImageModel) {
    return envImageModel.startsWith('models/') ? envImageModel : `models/${envImageModel}`
  }

  const now = Date.now()
  if (!forceRefresh && cachedImageModel && now < cachedImageModelExpiry) {
    return cachedImageModel
  }

  const models = await fetchAvailableModels(apiKey, forceRefresh)

  // Filtrar modelos que soporten generación de imagen
  const imageEligible = models.filter((m) => {
    const n = m.name.toLowerCase()
    return (
      n.includes('imagen') ||
      n.includes('image-generation') ||
      n.includes('generate-image') ||
      (Array.isArray(m.supportedGenerationMethods) &&
        (m.supportedGenerationMethods.includes('predict') ||
          m.supportedGenerationMethods.includes('generateImage') ||
          m.supportedGenerationMethods.includes('imageGeneration')))
    )
  })

  const imagen3 = imageEligible.find((m) => m.name.toLowerCase().includes('imagen-3'))
  const chosen = imagen3 || imageEligible[0]

  if (chosen) {
    cachedImageModel = chosen.name.startsWith('models/') ? chosen.name : `models/${chosen.name}`
    cachedImageModelExpiry = now + 1000 * 60 * 30
    return cachedImageModel
  }

  // Fallback de seguridad
  return 'models/imagen-3.0-generate-002'
}

async function generateSingleImage(prompt: string, aspectRatio: string, apiKey: string) {
  let modelName = await resolveImageModel(apiKey)

  const callPredict = async (mName: string) => {
    const cleanName = mName.startsWith('models/') ? mName : `models/${mName}`
    const url = `https://generativelanguage.googleapis.com/v1beta/${cleanName}:predict?key=${apiKey}`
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

      if (!res.ok) {
        const errText = await res.text()
        console.error(`[IMAGEN ${cleanName} FAIL ${res.status}]`, errText)
        return { ok: false, status: res.status, error: errText }
      }

      const data = await res.json()
      const b64 = data.predictions?.[0]?.bytesBase64Encoded
      const mime = data.predictions?.[0]?.mimeType || 'image/jpeg'
      if (b64) {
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
      return { ok: false, status: 500, error: 'Sin datos base64' }
    } catch (err: any) {
      console.error(`[IMAGEN ${cleanName} EXCEPTION]`, err)
      return { ok: false, status: 500, error: err?.message || String(err) }
    }
  }

  let result = await callPredict(modelName)

  // Si da 404 o 400, refrescar lista y reintentar
  if (!result.ok && (result.status === 404 || result.status === 400)) {
    console.warn(`[IMAGEN 404] Modelo ${modelName} falló. Auto-detectando alternativa...`)
    cachedImageModel = null
    const freshModel = await resolveImageModel(apiKey, true)
    if (freshModel !== modelName) {
      modelName = freshModel
      result = await callPredict(modelName)
    }

    // Si aún falla, probar candidatos conocidos
    if (!result.ok) {
      const fallbacks = [
        'models/imagen-3.0-generate-002',
        'models/imagen-3.0-generate-001',
        'models/imagen-3.0-fast-generate-001',
      ].filter((f) => f !== modelName)

      for (const fb of fallbacks) {
        result = await callPredict(fb)
        if (result.ok) {
          cachedImageModel = fb
          break
        }
      }
    }
  }

  return result.ok && result.data ? result.data : null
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
      console.error('[DISEÑADOR IA ERROR] GEMINI_API_KEY no está configurada en las variables de entorno.')
      return NextResponse.json(
        { error: 'No se pudo generar con la IA, intenta de nuevo' },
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

      // Limpiar y normalizar base64 y mimeType
      const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
      let normMime = (imageMimeType || 'image/jpeg').toLowerCase().trim()
      if (normMime === 'image/jpg') normMime = 'image/jpeg'
      if (!normMime.includes('/')) normMime = `image/${normMime}`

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

      let contentModel = await resolveContentModel(apiKey)

      const callGenerateContent = async (mName: string, withJsonMime = true) => {
        const cleanName = mName.startsWith('models/') ? mName : `models/${mName}`
        const url = `https://generativelanguage.googleapis.com/v1beta/${cleanName}:generateContent?key=${apiKey}`
        try {
          const reqBody: any = {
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
            },
          }

          if (withJsonMime) {
            reqBody.generationConfig.responseMimeType = 'application/json'
          }

          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reqBody),
          })

          if (!res.ok) {
            const errText = await res.text()
            console.error(`[GEMINI MULTIMODAL ${cleanName} FAIL ${res.status}]`, errText)
            return { ok: false, status: res.status, error: errText }
          }

          const jsonRes = await res.json()
          const rawText = jsonRes.candidates?.[0]?.content?.parts?.[0]?.text
          if (rawText) {
            try {
              const cleanedText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim()
              const jsonMatch = cleanedText.match(/\{[\s\S]*\}/)
              const jsonToParse = jsonMatch ? jsonMatch[0] : cleanedText
              const parsed = JSON.parse(jsonToParse)
              return { ok: true, data: parsed }
            } catch (pe) {
              console.error(`[GEMINI MULTIMODAL ${cleanName} JSON PARSE ERROR]`, pe, rawText)
              return { ok: false, status: 500, error: 'Error parseando JSON de respuesta' }
            }
          }
          return { ok: false, status: 500, error: 'Respuesta sin contenido generado' }
        } catch (e: any) {
          console.error(`[GEMINI MULTIMODAL ${cleanName} EXCEPTION]`, e)
          return { ok: false, status: 500, error: e?.message || String(e) }
        }
      }

      let mmResult = await callGenerateContent(contentModel)

      // Si da 404 o 400, refrescar y reintentar con auto-detección
      if (!mmResult.ok && (mmResult.status === 404 || mmResult.status === 400)) {
        console.warn(`[GEMINI MULTIMODAL 404] Modelo ${contentModel} falló. Auto-detectando alternativa...`)
        cachedContentModel = null
        const freshModel = await resolveContentModel(apiKey, true)
        if (freshModel !== contentModel) {
          contentModel = freshModel
          mmResult = await callGenerateContent(contentModel)
        }

        // Si todavía falla, probar alternativas de la lista
        if (!mmResult.ok) {
          const allModels = await fetchAvailableModels(apiKey)
          const alternates = allModels
            .filter(
              (m) =>
                Array.isArray(m.supportedGenerationMethods) &&
                m.supportedGenerationMethods.includes('generateContent') &&
                m.name !== contentModel &&
                !m.name.toLowerCase().includes('embedding')
            )
            .map((m) => (m.name.startsWith('models/') ? m.name : `models/${m.name}`))

          for (const alt of alternates.slice(0, 3)) {
            mmResult = await callGenerateContent(alt)
            if (mmResult.ok) {
              cachedContentModel = alt
              break
            }
          }
        }
      }

      if (!mmResult.ok || !mmResult.data) {
        console.error('[DISEÑADOR IA ERROR] Fallaron todos los intentos de análisis multimodal:', mmResult?.error)
        return NextResponse.json(
          { error: 'No se pudo generar con la IA, intenta de nuevo' },
          { status: 502 }
        )
      }

      const multimodalData = mmResult.data

      // Validar y sanear colores hex
      const primary = isValidHex(multimodalData.primary_color) ? multimodalData.primary_color : '#0d381e'
      const secondary = isValidHex(multimodalData.secondary_color) ? multimodalData.secondary_color : '#1b5e20'
      const accent = isValidHex(multimodalData.accent_color) ? multimodalData.accent_color : '#d4af37'
      const fontFamily = normalizeFont(multimodalData.font_family)
      const fontDesc = multimodalData.font_style_description || 'Tipografía elegante recomendada'

      // Generar Logo y Banner con Imagen inspirados en la referencia
      const logoPrompt =
        multimodalData.logo_prompt ||
        'Luxury minimalist perfume brand logo, clean elegant vector design, gold and emerald, black background'
      const bannerPrompt =
        multimodalData.banner_prompt ||
        'Panoramic luxury perfume store boutique header banner 16:9, ambient cinematic lighting, golden details'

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
      return NextResponse.json(
        { error: 'Debes proporcionar una descripción o prompt para generar la imagen.' },
        { status: 400 }
      )
    }

    const generated = await generateSingleImage(prompt, aspectRatio, apiKey)

    if (!generated) {
      console.error('[DISEÑADOR IA ERROR] Falló la generación de imagen.')
      return NextResponse.json(
        { error: 'No se pudo generar con la IA, intenta de nuevo' },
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
    console.error('[DISEÑADOR IA EXCEPTION]', err)
    return NextResponse.json(
      { error: 'No se pudo generar con la IA, intenta de nuevo' },
      { status: 500 }
    )
  }
}
