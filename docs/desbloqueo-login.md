# Guía de Desbloqueo y Gestión de IPs en Login (Infinite Smells)

Este documento detalla cómo funciona el control de acceso, por qué se bloquean IPs y el procedimiento para liberar accesos bloqueados en el panel administrativo (`/admin/login`).

---

## 1. Niveles de Rate Limiting en la Plataforma

Existen **dos capas independientes** de limitación de tasa:

### Capa 1: Nivel Aplicación (Next.js en Vercel)
- **Implementación:** `src/actions/auth.ts` (`checkLoginRateLimitAction`) y `src/app/api/auth/login/route.ts`.
- **Regla:** Máximo 10 intentos por minuto por dirección IP.
- **Respuesta:** Devuelve código HTTP `429` con encabezado `Retry-After: <segundos>` y mensaje en pantalla:
  `Demasiados intentos, espera X minutos (o segundos).`
- **Almacenamiento:** Memoria RAM del proceso serverless de Vercel (`Map`).
- **Desbloqueo:** Se libera automáticamente tras 60 segundos o al realizar un redeploy en Vercel.

### Capa 2: Nivel Servicio de Autenticación (Supabase GoTrue)
- **Implementación:** Motor interno de autenticación de Supabase (GoTrue).
- **Regla:** Límite global por IP para solicitudes de contraseña en `/auth/v1/token?grant_type=password` (por defecto 30 solicitudes/hora por IP).
- **Comportamiento:** Si se supera este límite (típico en pruebas continuas o servidores de QA), GoTrue rechaza las peticiones con error `429` (`over_request_rate_limit` o `Email rate limit exceeded`).
- **Persistencia:** **NO se borra con un redeploy de Vercel**, ya que vive en la infraestructura de Supabase.

---

## 2. Procedimiento para Desbloquear IPs Inmediatamente

### Opción A: Desde Supabase Dashboard (Recomendado y sin tocar BD)
1. Inicia sesión en [Supabase Dashboard](https://supabase.com/dashboard).
2. Selecciona el proyecto de **Infinite Smells**.
3. En el menú lateral izquierdo, haz clic en el icono de **Project Settings** (engranaje) y luego en **Authentication**.
4. Desplázate hasta la sección **Rate Limits**.
5. Localiza el campo **Email Sign In** (intentos de inicio de sesión por hora).
6. Aumenta la cuota a un valor alto (ejemplo: `500` o `1000`) o deshabilítalo temporalmente.
7. Haz clic en **Save changes**. La IP quedará desbloqueada al instante.

---

### Opción B: Mediante SQL en Supabase SQL Editor
Si prefieres auditar o purgar el historial desde el **SQL Editor** de Supabase con rol postgres:

```sql
-- 1. Consultar los últimos registros de intentos y errores de autenticación por IP
SELECT 
  created_at, 
  ip_address, 
  action, 
  payload->>'error' AS error_detalle
FROM auth.audit_log_entries 
ORDER BY created_at DESC 
LIMIT 25;

-- 2. Limpiar el historial de auditoría de las últimas 24 horas para reiniciar el contador de tasa
DELETE FROM auth.audit_log_entries 
WHERE created_at > now() - interval '24 hours';

-- 3. Verificar si el usuario administrador fue marcado con restricción temporal (banned_until)
SELECT id, email, banned_until 
FROM auth.users 
WHERE email = 'jordanyjames623@gmail.com';

-- 4. Si banned_until tuviera una marca de tiempo, desbloquearlo inmediatamente:
UPDATE auth.users 
SET banned_until = NULL 
WHERE email = 'jordanyjames623@gmail.com';
```

---

## 3. Prevención de Rebotes en Middleware Multi-tenant
El middleware (`src/middleware.ts`) está configurado para propagar siempre la instancia `response` enriquecida con las cookies de sesión gestionadas por Supabase SSR (`applySecurityHeaders(response, isPrivateArea)`), garantizando que las sesiones frescas no se pierdan entre redirecciones.
