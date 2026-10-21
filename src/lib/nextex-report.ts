/**
 * NEXTEХ VIGÍA — Reportero de Eventos de Seguridad (IS-VIG-1)
 * Envía eventos de seguridad de forma asíncrona a la central de vigilancia NEXTEХ.
 * No lanza excepciones bajo ninguna circunstancia para no interrumpir el flujo de la aplicación.
 */

export async function reportSecurityEvent(
  event_type: string,
  ip?: string | null,
  detail?: Record<string, any>
): Promise<void> {
  const siteKey = process.env.NEXTEX_SITE_KEY;
  if (!siteKey || !siteKey.trim()) {
    // Reporte desactivado silenciosamente si no existe la clave configurada
    return;
  }

  const endpoint = "https://nextex-seven.vercel.app/api/vigia/events";
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000); // 2 segundos de timeout

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${siteKey.trim()}`,
      },
      body: JSON.stringify({
        event_type,
        ip: ip || undefined,
        detail: detail || undefined,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(
        `[VIGIA] Aviso: HTTP ${res.status} al reportar evento ${event_type}: ${errText}`
      );
    }
  } catch (err: any) {
    // NUNCA relanzar la excepción: todo error se captura y solo se loguea
    console.error(
      `[VIGIA] Error reportando evento de seguridad (${event_type}):`,
      err?.message || err
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
