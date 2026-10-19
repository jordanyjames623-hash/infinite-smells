import { NextResponse } from 'next/server'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export const dynamic = 'force-dynamic'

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

    const body = await req.json()
    const prompt = (body.prompt || '').trim()
    const aspectRatio = body.aspectRatio || '1:1' // '1:1', '16:9', '4:3', etc.

    if (!prompt) {
      return NextResponse.json({ error: 'Debes proporcionar una descripción o prompt para generar la imagen.' }, { status: 400 })
    }

    // Modelos de generación de imágenes de Google Imagen / Gemini
    const candidateModels = [
      'imagen-3.0-generate-002',
      'imagen-3.0-generate-001',
    ]

    let lastError = ''
    let generatedImage: { base64: string; mimeType: string } | null = null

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
            generatedImage = { base64: b64, mimeType: mime }
            break
          }
        } else {
          const errText = await res.text()
          lastError = errText
          console.warn(`[GEMINI IMAGEN ${model} FAIL]`, res.status, errText)
        }
      } catch (err: any) {
        lastError = err.message || String(err)
        console.warn(`[GEMINI IMAGEN ${model} EXCEPTION]`, err)
      }
    }

    if (!generatedImage) {
      let parsedErr = lastError
      try {
        const j = JSON.parse(lastError)
        parsedErr = j.error?.message || j.message || lastError
      } catch {}
      return NextResponse.json(
        { error: parsedErr || 'No se pudo generar la imagen con la API de Gemini Imagen.' },
        { status: 502 }
      )
    }

    const dataUrl = `data:${generatedImage.mimeType};base64,${generatedImage.base64}`

    return NextResponse.json({
      success: true,
      imageUrl: dataUrl,
      base64Data: generatedImage.base64,
      mimeType: generatedImage.mimeType,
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
