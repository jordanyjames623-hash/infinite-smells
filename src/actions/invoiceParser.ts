'use server'

import zlib from 'zlib'
import { getAdminClient } from '@/lib/supabase/admin'
import { requireTenantRole, companyScopeOr } from '@/lib/serverAuth'
import type { PurchaseOrderItemInput } from '@/actions/purchases'

export interface ParsedInvoiceItem extends PurchaseOrderItemInput {
  isCatalogMatch: boolean
  originalText?: string
}

export interface ParseInvoiceResponse {
  success: boolean
  error?: string
  invoiceNumber?: string | null
  supplierId?: string | null
  supplierName?: string | null
  items: ParsedInvoiceItem[]
  matchedCount: number
  unmatchedCount: number
  totalEstimated: number
  rawTextPreview?: string
}

// M-05 (P1 dic-2026): topes anti-DoS para la subida y descompresión de facturas.
// Una factura real de suplidor pesa KB; estos límites son holgados para uso
// legítimo y frenan ZIP bombs / PDFs con streams gigantes.
const MAX_INVOICE_FILE_BYTES = 10 * 1024 * 1024 // 10 MB
const MAX_RAW_TEXT_CHARS = 500_000
const MAX_ZIP_ENTRIES = 200
const MAX_UNZIP_TOTAL_BYTES = 20 * 1024 * 1024 // 20 MB descomprimidos en total
const MAX_UNZIP_ENTRY_BYTES = 10 * 1024 * 1024 // 10 MB por entrada
const MAX_PDF_STREAMS = 500
const MAX_PDF_TEXT_CHARS = 2_000_000
const MAX_EXCEL_ROWS = 10_000
const MAX_TEXT_LINES = 20_000

/**
 * Escapa un texto para usarlo literal dentro de `new RegExp(...)`.
 * Sin esto, un SKU/nombre con `(` sin cerrar tumba el parseo (SyntaxError)
 * y un patrón con cuantificadores anidados es vector ReDoS.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Descomprime un archivo ZIP en memoria para extraer archivos internos de un .xlsx
 */
function unzipBuffer(buf: Buffer): Record<string, string> {
  const files: Record<string, string> = {}
  let offset = 0
  let entryCount = 0
  let totalBytes = 0

  while (offset < buf.length - 4) {
    const sig = buf.readUInt32LE(offset)
    if (sig !== 0x04034b50) {
      const next = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset + 1)
      if (next === -1) break
      offset = next
      continue
    }

    // M-05: tope de entradas (un ZIP con miles de entradas no es una factura)
    entryCount += 1
    if (entryCount > MAX_ZIP_ENTRIES) break

    const method = buf.readUInt16LE(offset + 8)
    const compSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.toString('utf8', offset + 30, offset + 30 + nameLen)
    const dataStart = offset + 30 + nameLen + extraLen
    const data = buf.subarray(dataStart, dataStart + compSize)

    try {
      if (method === 8) {
        // M-05: maxOutputLength frena la expansión (ZIP bomb) por entrada
        const out = zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIP_ENTRY_BYTES })
        totalBytes += out.length
        if (totalBytes > MAX_UNZIP_TOTAL_BYTES) break
        files[name] = out.toString('utf8')
      } else if (method === 0) {
        totalBytes += data.length
        if (totalBytes > MAX_UNZIP_TOTAL_BYTES) break
        files[name] = data.toString('utf8')
      }
    } catch {
      // Ignorar archivos corruptos o no requeridos
    }

    offset = dataStart + compSize
  }

  return files
}

/**
 * Parsea hojas XML de un archivo Excel (.xlsx)
 */
function parseExcelToRows(buf: Buffer): string[][] {
  const zipFiles = unzipBuffer(buf)
  const sharedStringsXml = zipFiles['xl/sharedStrings.xml'] || ''
  const sharedStrings: string[] = []

  if (sharedStringsXml) {
    const siMatches = sharedStringsXml.match(/<si>(.*?)<\/si>/g) || []
    for (const si of siMatches) {
      const tMatches = si.match(/<t[^>]*>(.*?)<\/t>/g) || []
      const fullText = tMatches.map((t) => t.replace(/<[^>]+>/g, '')).join('')
      sharedStrings.push(fullText)
    }
  }

  const sheetKeys = Object.keys(zipFiles).filter((k) => k.startsWith('xl/worksheets/sheet'))
  const allRows: string[][] = []

  for (const sheetKey of sheetKeys) {
    const sheetXml = zipFiles[sheetKey] || ''
    const rowMatches = sheetXml.match(/<row[^>]*>(.*?)<\/row>/g) || []
    for (const rXml of rowMatches) {
      const row: string[] = []
      const cellMatches = rXml.match(/<c[^>]*>(.*?)<\/c>|<c[^>]*\/>/g) || []
      for (const cXml of cellMatches) {
        const isString = cXml.includes('t="s"')
        const vMatch = cXml.match(/<v>(.*?)<\/v>/)
        if (vMatch) {
          let val = vMatch[1]
          if (isString) {
            const idx = parseInt(val, 10)
            val = sharedStrings[idx] ?? val
          }
          row.push(val.trim())
        } else {
          row.push('')
        }
      }
      if (row.some((cell) => cell.length > 0)) {
        allRows.push(row)
        // M-05: tope de filas (una factura real no tiene 10.000 renglones)
        if (allRows.length >= MAX_EXCEL_ROWS) return allRows
      }
    }
  }

  return allRows
}

/**
 * Extrae texto de un archivo PDF descomprimiendo sus streams internos
 */
function extractPdfText(buf: Buffer): string {
  let text = ''
  let idx = 0
  let streamCount = 0

  while (true) {
    const sIdx = buf.indexOf('stream', idx)
    if (sIdx === -1) break

    // M-05: tope de streams por archivo
    streamCount += 1
    if (streamCount > MAX_PDF_STREAMS) break

    let dataStart = sIdx + 6
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2
    else if (buf[dataStart] === 0x0a || buf[dataStart] === 0x0d) dataStart += 1

    const eIdx = buf.indexOf('endstream', dataStart)
    if (eIdx === -1) break

    const streamData = buf.subarray(dataStart, eIdx)
    let decompressed: Buffer | null = null

    try {
      // M-05: maxOutputLength en AMBOS inflates — sin él, el fallback
      // inflateRawSync anularía el tope del primer intento
      decompressed = zlib.inflateSync(streamData, { maxOutputLength: MAX_UNZIP_ENTRY_BYTES })
    } catch {
      try {
        decompressed = zlib.inflateRawSync(streamData, { maxOutputLength: MAX_UNZIP_ENTRY_BYTES })
      } catch {
        decompressed = streamData
      }
    }

    if (decompressed) {
      const str = decompressed.toString('latin1')
      const matches = str.match(/\((.*?)\)\s*T[jJ]/g) || str.match(/\[(.*?)\]\s*TJ/g)
      if (matches) {
        for (const m of matches) {
          const innerMatches = m.match(/\((.*?)\)/g)
          if (innerMatches) {
            for (const im of innerMatches) {
              text += im.slice(1, -1) + ' '
            }
          }
        }
        text += '\n'
      } else {
        const parenMatches = str.match(/\(([^()]{2,})\)/g)
        if (parenMatches) {
          text += parenMatches.map((p) => p.slice(1, -1)).join(' ') + '\n'
        }
      }
      // M-05: tope de texto acumulado por archivo
      if (text.length >= MAX_PDF_TEXT_CHARS) break
    }

    idx = eIdx + 9
  }

  return text.slice(0, MAX_PDF_TEXT_CHARS)
}

/**
 * Busca coincidencia de producto en el catálogo
 */
function matchProductInCatalog(line: string, catalog: any[]) {
  const norm = line.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  let best: any = null
  let maxScore = 0

  for (const p of catalog) {
    let score = 0
    const pName = (p.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const pBrand = (p.brand || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const pSku = (p.sku || '').toLowerCase().trim()

    if (pSku && norm.includes(pSku)) score += 100
    if (norm.includes(pName)) score += 50
    if (pBrand && norm.includes(pBrand)) score += 20

    const words = pName.split(/\s+/).filter((w: string) => w.length > 2)
    let matchedWords = 0
    for (const w of words) {
      if (norm.includes(w)) matchedWords++
    }
    if (words.length > 0 && matchedWords === words.length) score += 35
    else score += matchedWords * 6

    if (score > maxScore && score >= 35) {
      maxScore = score
      best = p
    }
  }

  return best
}

/**
 * Extrae cantidades, costos y tamaño de un renglón de texto
 */
function extractQuantityAndCost(line: string, matchedProduct: any) {
  let workingLine = line
  if (matchedProduct) {
    // M-05: escapar SKU/nombre/marca antes de usarlos como patrón — un
    // `(` sin cerrar tumbaba el parseo y `.*` casaba de más
    if (matchedProduct.sku) workingLine = workingLine.replace(new RegExp(escapeRegExp(matchedProduct.sku), 'gi'), ' ')
    if (matchedProduct.name) workingLine = workingLine.replace(new RegExp(escapeRegExp(matchedProduct.name), 'gi'), ' ')
    if (matchedProduct.brand) workingLine = workingLine.replace(new RegExp(escapeRegExp(matchedProduct.brand), 'gi'), ' ')
  }

  const sizeMatch = line.match(/\b(\d{2,3}\s*ml|tester)\b/i)
  const size = sizeMatch ? sizeMatch[1].replace(/\s+/g, '') : '100ml'
  if (sizeMatch) workingLine = workingLine.replace(sizeMatch[0], ' ')

  let qty = 1
  const qtyMatch =
    workingLine.match(/(?:cant(?:idad)?|uds|unidades|qty|x)\s*[:=]?\s*(\d+)/i) ||
    workingLine.match(/\b(\d+)\s*(?:uds|unidades|cant|pzas|piezas|x)\b/i)
  if (qtyMatch) {
    qty = parseInt(qtyMatch[1], 10)
    workingLine = workingLine.replace(qtyMatch[0], ' ')
  }

  let unitCost = 0
  const costMatch = workingLine.match(
    /(?:unit(?:ario)?|costo|precio|price|cost|c\/u)\s*[:=]?\s*(?:RD\$|USD|\$)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]+)?)/i
  )
  if (costMatch) {
    unitCost = parseFloat(costMatch[1].replace(/,/g, ''))
    workingLine = workingLine.replace(costMatch[0], ' ')
  }

  // Descartar subtotales y totales si están explicitamente rotulados
  workingLine = workingLine.replace(/(?:total|subtotal)\s*[:=]?\s*(?:RD\$|USD|\$)?\s*[0-9,.]+/gi, ' ')

  // Extraer números restantes
  const remainingNumbers: number[] = []
  const numRegex = /(?:RD\$|USD|\$)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)/g
  let m: RegExpExecArray | null

  while ((m = numRegex.exec(workingLine)) !== null) {
    if (m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ''))
      if (!isNaN(val) && val > 0) remainingNumbers.push(val)
    }
  }

  if (unitCost === 0) {
    const costs = remainingNumbers.filter((n) => n >= 50)
    if (costs.length > 0) unitCost = costs[0]
  }

  if (qty === 1 && !qtyMatch) {
    const smallInts = remainingNumbers.filter((n) => Number.isInteger(n) && n >= 1 && n < 500 && n !== unitCost)
    if (smallInts.length > 0) qty = smallInts[0]
  }

  return { size, qty, unitCost }
}

/**
 * Server action principal: Parsea PDF, Excel (.xlsx), CSV o texto libre de una factura de suplidor
 */
export async function parseSupplierInvoiceAction(formData: FormData): Promise<ParseInvoiceResponse> {
  try {
    // M-05: guard de tenant/rol. El companyId viene de FormData (no confiable):
    // se valida contra los accesos del usuario y se usa SIEMPRE el companyId
    // efectivo de la sesión. Solo admin/manager: el flujo alimenta la creación
    // de órdenes de compra (purchases.ts exige admin/manager) y lee el
    // catálogo con precios de la empresa. Lanza si no autoriza; el catch
    // general de la acción lo convierte en success:false.
    const requestedCompanyId = formData.get('companyId') as string | null
    const auth = await requireTenantRole(['admin', 'manager'], requestedCompanyId)
    const companyId = auth.companyId

    const admin = getAdminClient()
    const file = formData.get('file') as File | null
    const rawTextInput = (formData.get('rawText') as string | null)?.trim() || ''

    if (!file && !rawTextInput) {
      return {
        success: false,
        error: 'Debes subir un archivo PDF/Excel o pegar el texto de la factura',
        items: [],
        matchedCount: 0,
        unmatchedCount: 0,
        totalEstimated: 0,
      }
    }

    // M-05: topes de entrada antes de leer nada a memoria
    if (file && file.size > MAX_INVOICE_FILE_BYTES) {
      return {
        success: false,
        error: 'El archivo supera el tamaño máximo permitido (10 MB)',
        items: [],
        matchedCount: 0,
        unmatchedCount: 0,
        totalEstimated: 0,
      }
    }
    if (rawTextInput.length > MAX_RAW_TEXT_CHARS) {
      return {
        success: false,
        error: 'El texto pegado supera el tamaño máximo permitido (500.000 caracteres)',
        items: [],
        matchedCount: 0,
        unmatchedCount: 0,
        totalEstimated: 0,
      }
    }

    // 1. Cargar catálogo de productos de la empresa (empresa efectiva de la sesión)
    // NULL legacy solo para la principal (companyScopeOr); el resto, .eq estricto.
    const companyScope = companyScopeOr(companyId)
    let prodsQuery = admin.from('products').select('id, name, sku, brand, price').eq('active', true).order('name')
    if (companyScope) {
      prodsQuery = prodsQuery.or(companyScope)
    } else {
      prodsQuery = prodsQuery.eq('company_id', companyId)
    }
    const { data: catalogProducts } = await prodsQuery
    const catalog = catalogProducts || []

    // 2. Cargar proveedores existentes para matching automático
    let supQuery = admin.from('suppliers').select('id, name').order('name')
    if (companyScope) {
      supQuery = supQuery.or(companyScope)
    } else {
      supQuery = supQuery.eq('company_id', companyId)
    }
    const { data: dbSuppliers } = await supQuery
    const suppliers = dbSuppliers || []

    let fullTextContent = ''
    let excelRows: string[][] = []

    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer())
      const filename = (file.name || '').toLowerCase()

      if (filename.endsWith('.xlsx')) {
        excelRows = parseExcelToRows(buffer)
        fullTextContent = excelRows.map((r) => r.join(' ')).join('\n')
      } else if (filename.endsWith('.pdf')) {
        fullTextContent = extractPdfText(buffer)
      } else if (filename.endsWith('.csv') || filename.endsWith('.tsv') || filename.endsWith('.txt')) {
        fullTextContent = buffer.toString('utf8')
      } else {
        // Fallback a texto plano o pdf
        fullTextContent = extractPdfText(buffer) || buffer.toString('utf8')
      }
    }

    if (rawTextInput) {
      fullTextContent += '\n' + rawTextInput
    }

    if (!fullTextContent.trim() && excelRows.length === 0) {
      return {
        success: false,
        error: 'No se pudo extraer texto legible del archivo adjunto. Asegúrate de que no sea una imagen escaneada sin texto seleccionable.',
        items: [],
        matchedCount: 0,
        unmatchedCount: 0,
        totalEstimated: 0,
      }
    }

    // 3. Detectar número de factura / referencia
    const invMatch = fullTextContent.match(
      /(?:Factura|Invoice|No\.?|Doc|Order|Ref|Referencia|#)\s*[:#\-]?\s*([A-Za-z0-9\-_/]{3,25})/i
    )
    const detectedInvoiceNumber = invMatch ? invMatch[1].trim() : null

    // 4. Detectar proveedor si el nombre coincide con alguno en el directorio
    let detectedSupplierId: string | null = null
    let detectedSupplierName: string | null = null

    for (const sup of suppliers) {
      if (sup.name && fullTextContent.toLowerCase().includes(sup.name.toLowerCase())) {
        detectedSupplierId = sup.id
        detectedSupplierName = sup.name
        break
      }
    }

    // 5. Procesar renglones de productos
    const detectedItems: ParsedInvoiceItem[] = []

    // Caso A: Si es Excel estructurado con filas
    if (excelRows.length > 0) {
      for (const row of excelRows) {
        const rowStr = row.join(' ').trim()
        if (rowStr.length < 5) continue
        // Ignorar encabezados de columnas
        if (/^(c[oó]digo|sku|descripci[oó]n|producto|cant|precio|total|subtotal)/i.test(row[0] || '')) continue

        const matchedProd = matchProductInCatalog(rowStr, catalog)
        const { size, qty, unitCost } = extractQuantityAndCost(rowStr, matchedProd)

        if (matchedProd) {
          detectedItems.push({
            productId: matchedProd.id,
            productName: matchedProd.name,
            sku: matchedProd.sku,
            brand: matchedProd.brand,
            size: size || '100ml',
            quantity: qty,
            unitCost: unitCost || Number(matchedProd.suggestedCost) || 0,
            isCatalogMatch: true,
            originalText: rowStr,
          })
        } else if (unitCost > 0 || qty > 1) {
          // Renglón de producto no vinculado directamente
          const cleanDesc = row[0] && row[0].length > 4 ? row[0] : rowStr.slice(0, 45)
          detectedItems.push({
            productId: '',
            productName: cleanDesc,
            sku: null,
            brand: null,
            size: size || '100ml',
            quantity: qty,
            unitCost: unitCost,
            isCatalogMatch: false,
            originalText: rowStr,
          })
        }
      }
    }

    // Caso B: Si es PDF, CSV o texto libre (procesar por líneas)
    if (detectedItems.length === 0 && fullTextContent) {
      const rawLines = fullTextContent.split(/\r?\n/)
      let processedLines = 0
      for (const line of rawLines) {
        // M-05: tope de líneas procesadas por factura
        if (processedLines >= MAX_TEXT_LINES) break
        processedLines += 1
        const trimmed = line.trim()
        if (trimmed.length < 6) continue
        if (/^(factura|invoice|fecha|date|subtotal|total|balance|tax|itbis|cliente|suplidor|rnc)/i.test(trimmed)) continue

        const matchedProd = matchProductInCatalog(trimmed, catalog)
        if (matchedProd) {
          const { size, qty, unitCost } = extractQuantityAndCost(trimmed, matchedProd)
          detectedItems.push({
            productId: matchedProd.id,
            productName: matchedProd.name,
            sku: matchedProd.sku,
            brand: matchedProd.brand,
            size: size || '100ml',
            quantity: qty,
            unitCost: unitCost || Number(matchedProd.suggestedCost) || 0,
            isCatalogMatch: true,
            originalText: trimmed,
          })
        }
      }
    }

    // Deduplicar si el mismo producto fue detectado múltiples veces en el mismo renglón
    const uniqueItems: ParsedInvoiceItem[] = []
    const seenIds = new Set<string>()

    for (const it of detectedItems) {
      if (it.productId) {
        if (seenIds.has(it.productId)) {
          // Sumar cantidad si ya existía
          const existing = uniqueItems.find((u) => u.productId === it.productId)
          if (existing) existing.quantity += it.quantity
        } else {
          seenIds.add(it.productId)
          uniqueItems.push(it)
        }
      } else {
        uniqueItems.push(it)
      }
    }

    const matchedCount = uniqueItems.filter((i) => i.isCatalogMatch).length
    const unmatchedCount = uniqueItems.length - matchedCount
    const totalEstimated = uniqueItems.reduce((acc, it) => acc + (it.quantity * it.unitCost), 0)

    return {
      success: true,
      invoiceNumber: detectedInvoiceNumber,
      supplierId: detectedSupplierId,
      supplierName: detectedSupplierName,
      items: uniqueItems,
      matchedCount,
      unmatchedCount,
      totalEstimated,
      rawTextPreview: fullTextContent.slice(0, 300),
    }
  } catch (err: any) {
    console.error('Error parseando factura de suplidor:', err)
    return {
      success: false,
      error: err?.message || 'Error inesperado al procesar la factura',
      items: [],
      matchedCount: 0,
      unmatchedCount: 0,
      totalEstimated: 0,
    }
  }
}
