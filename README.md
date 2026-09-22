# Infinite Smells · Tienda + Sistema interno

Next.js 14 (App Router) · React · TypeScript · Tailwind · Supabase (Auth + Postgres + Storage).

- **Catálogo público** (`/`, `/catalogo`, `/producto/[slug]`, `/carrito`): sin login ni cuentas. El carrito vive en el navegador del visitante y solo guarda IDs y cantidades.
- **Sistema interno** (`/admin/...`): solo personal, con Google, Apple o correo. Todo trabaja sobre la misma base de datos en Supabase.
- **Seguridad**: está en la base de datos (RLS y funciones). El navegador nunca envía precios ni porcentajes: el servidor calcula todo.

## 1. Ejecutar en tu computadora
```bash
npm install
npm run typecheck   # debe terminar sin errores
npm run dev         # http://localhost:3000
```
`.env.local` ya trae la URL y la clave pública de tu proyecto de Supabase. `.env.example` muestra las variables:

| Variable | Para qué |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública (anon) |
| `NEXT_PUBLIC_SITE_URL` | URL pública del sitio (en producción, tu dominio) |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Respaldo del número de WhatsApp. El número real se cambia en **Admin → Configuración** |

## 2. Tu primer acceso como administrador
La base de datos ya está creada en Supabase. Una cuenta nueva queda **inactiva** hasta que un admin la active.

1. En Supabase → **Authentication → Users → Add user**, crea tu usuario con correo y contraseña (o inicia sesión con Google cuando lo configures).
2. Abre `/admin/login` e inicia sesión. Verás “Cuenta pendiente de aprobación”.
3. En Supabase → **SQL Editor**, ejecuta (con tu correo):
   ```sql
   update public.profiles set role = 'admin', active = true where email = 'tu-correo@ejemplo.com';
   ```
4. Recarga `/admin`. A partir de ahí, activas y asignas roles y puntos de venta desde **Admin → Usuarios**.
5. En **Admin → Configuración** escribe el WhatsApp que recibe los pedidos (código de país + número, por ejemplo `18095551234`).

## 3. Configurar Google (solo personal)
1. Ve a **Google Cloud Console → APIs y servicios → Pantalla de consentimiento de OAuth**. Elige “Externo”, pon el nombre de la app y tu correo, y guarda.
2. Ve a **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
3. En **URI de redireccionamiento autorizados** agrega exactamente:
   `https://fmfcepxbpkrbpyivguni.supabase.co/auth/v1/callback`
4. Copia el **Client ID** y el **Client Secret**.
5. En Supabase → **Authentication → Sign In / Providers → Google**: actívalo y pega ambos valores.

## 4. Configurar Apple (solo personal)
Necesitas una cuenta de **Apple Developer Program** (99 USD/año) y un dominio real: Apple no acepta `localhost`.
1. En **developer.apple.com → Certificates, Identifiers & Profiles → Identifiers**, crea un **App ID** y activa “Sign in with Apple”.
2. Crea un **Services ID** (por ejemplo `com.infinitesmells.web`) y actívale “Sign in with Apple → Configure”:
   - **Domains**: `fmfcepxbpkrbpyivguni.supabase.co`
   - **Return URLs**: `https://fmfcepxbpkrbpyivguni.supabase.co/auth/v1/callback`
3. En **Keys**, crea una clave con “Sign in with Apple” y descarga el archivo `.p8`. Anota el **Key ID** y tu **Team ID**.
4. Genera el **client secret** (un JWT firmado con esa clave). Supabase explica cómo en su guía de “Login with Apple”. Dura como máximo 6 meses y debes renovarlo.
5. En Supabase → **Authentication → Providers → Apple**: actívalo. En “Client IDs” pon el Services ID y en “Secret Key” el JWT.

## 5. URLs de redirección (obligatorio)
En Supabase → **Authentication → URL Configuration**:
- **Site URL**: tu dominio (por ejemplo `https://infinite-smells.com`).
- **Redirect URLs**: agrega `http://localhost:3000/**` y `https://infinite-smells.com/**` (y `https://*.vercel.app/**` si usarás previsualizaciones).

## 6. Publicar (Vercel)
1. Sube este proyecto a GitHub e impórtalo en Vercel.
2. Agrega las 4 variables de entorno (con `NEXT_PUBLIC_SITE_URL` = tu dominio).
3. Conecta tu dominio y ponlo también en el paso 5. Los clientes solo reciben `https://tu-dominio/catalogo`; `/admin/login` no está enlazado desde el sitio público.

## Estructura
```
src/app/(site)/            catálogo público (inicio, catálogo, producto, carrito)
src/app/admin/login        acceso del personal
src/app/admin/(panel)/     dashboard, venta (POS), pedidos, productos, inventario,
                           clientes, descuentos, categorías, puntos de venta, usuarios, configuración
src/app/auth/callback      retorno de Google / Apple
src/middleware.ts          protege /admin
src/lib/whatsapp.ts        arma el mensaje del pedido
```

## Qué debes cambiar o completar
- **Logo**: `src/components/site/Logo.tsx` tiene un símbolo de infinito provisional. Reemplázalo por tu logo (por ejemplo `<img src="/logo.svg" />` con el archivo en `/public`).
- **Textos de “Nosotros”**: están en `src/app/(site)/page.tsx` como borrador.
- **Productos, fotos y stock**: cárgalos en Admin → Productos (las fotos se guardan en Supabase Storage).

## Códigos de cliente
- Se crean en **Admin → Clientes** (botón “Generar código”, por ejemplo `IS-7K4Q9X`) o a mano (`IS001`). Los códigos cortos y secuenciales son fáciles de adivinar; el sistema bloquea tras 8 intentos fallidos, pero los generados son más seguros.
- El cliente los escribe en el carrito. El servidor valida que exista, esté activo y calcula el descuento. El cliente nunca recibe su nombre ni su teléfono.

## Reglas de inventario
- Un pedido del catálogo entra **pendiente** y no descuenta nada. Al **confirmarlo** en Admin → Pedidos se descuenta del punto de venta elegido; al **cancelarlo** se devuelve.
- Una venta en **Nueva venta** (punto de venta) descuenta al instante.
- La disponibilidad pública sale del punto de venta marcado “Online” (por defecto, “Online”). Repón ese inventario, o al confirmar un pedido elige despachar desde otro punto de venta.
