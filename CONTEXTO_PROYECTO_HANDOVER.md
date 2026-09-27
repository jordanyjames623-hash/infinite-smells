# INFINITE SMELLS — REPORTE DE CONTEXTO Y MANUAL DE TRASPASO (HANDOVER)

Este documento contiene todo el historial técnico, arquitectura, permisos, archivos modificados, ciberseguridad y reglas del sistema implementadas en **Infinite Smells**. Está diseñado para ser copiado o importado en una nueva conversación para continuar el desarrollo sin perder contexto.

---

## 1. RESUMEN GENERAL DEL PROYECTO
- **Proyecto**: Infinite Smells (E-commerce y Sistema POS / Administrativo de Perfumería).
- **Stack Tecnológico**:
  - **Framework**: Next.js 14.2.15 (App Router, Server Actions, TypeScript).
  - **Base de Datos y Auth**: Supabase (PostgreSQL, Realtime WebSockets, Storage, Auth, RPCs).
  - **Estilos**: Tailwind CSS, Lucide Icons.
  - **Despliegue**: Vercel (`main` branch conectada a producción).
  - **Notificaciones**: Integración con API de Telegram y enlaces automatizados de WhatsApp.

---

## 2. ARQUITECTURA DE DATOS Y SUPABASE

### Tablas Principales
- `orders`: Almacena ventas POS, ventas de la web, pedidos bajo demanda y registros de ventas flash. Campos clave: `id`, `order_number`, `store_id`, `customer_id`, `customer_name`, `customer_phone`, `total`, `discount_amount`, `payment_method`, `payment_status`, `delivery_method`, `status`, `notes`, `receipt_url`, `created_at`.
- `order_items`: Artículos individuales de cada pedido con `order_id`, `product_id`, `quantity`, `unit_price`, `subtotal`.
- `products`: Catálogo de fragancias con `id`, `name`, `sku`, `brand`, `price`, `active`, `images`, `tags`.
- `inventory`: Existencias por punto de venta con `product_id`, `store_id`, `quantity`.
- `stores`: Puntos de venta físicos / online (`id`, `name`, `active`).
- `customers`: Clientes registrados con código de cliente (`code`), teléfono, correo, balance y compras acumuladas.
- `collaborators`: Red B2B / afiliados con comisiones acumuladas, balances y porcentaje de descuento/comisión.
- `credits`: Cuentas por cobrar a clientes, historial de abonos y fechas de vencimiento.
- `profiles`: Perfiles de usuarios con roles administrativos (`admin`, `manager`, `employee`, `staff`).

### Funciones y RPCs en Postgres / Supabase
- `create_pos_order`: Procesa ventas regulares con carrito, descuenta stock de `inventory` y valida código de cliente.
- `price_cart`: Calcula en servidor los precios, impuestos y descuentos aplicables antes de cobrar.
- `confirm_collaborator_order_commission`: Asienta comisiones a colaboradores cuando un pedido web es confirmado.

---

## 3. MÓDULOS DESARROLLADOS Y FUNCIONALIDADES

### A. Módulo Unificado "Crear venta / Gasto" (`/admin/venta`)
Ubicación: `src/app/admin/(panel)/venta/page.tsx`
- **Menú y Navegación**: Renombrado en la barra lateral a **"Crear venta / Gasto"**.
- **Pestaña Venta (`[ 🛒 Venta ]`)**:
  - **Modo POS Normal**: Búsqueda por SKU/nombre, adición de items con control de existencias, cálculo de descuento en vivo, selección de cliente y método de pago (efectivo, transferencia, tarjeta, crédito).
  - **Modo Venta Flash (`⚡ Venta Flash`)**: Venta rápida sin descontar stock físico del inventario.
    - Permite vincular cualquier fragancia del catálogo (incluso con stock 0) o escribir un concepto libre.
    - Campos de **Monto Invertido (Costo)** y **Monto de Venta**.
    - Cálculo automático de **Ganancia Neta (RD$)** y **Margen de Ganancia (%)** en tiempo real.
    - Genera factura formal con número correlativo en `orders`.
    - Modal de confirmación con botón directo para enviar recibo por WhatsApp.
- **Pestaña Gasto (`[ 💸 Gasto ]`)**:
  - Formulario de egresos directos de caja o cuentas bancarias.
  - Campos: Concepto obligatorio, Categoría (*Mercancía, Logística, Publicidad, Empaques, Alquiler, Sueldos, Otros*), Monto (RD$), Forma de pago (*Efectivo en caja, Transferencia, Tarjeta*), Proveedor / Beneficiario, No. Comprobante / Referencia y Notas.
  - Vinculación rápida: Al hacer clic en un perfume del catálogo estando en la pestaña de Gasto, se autocompleta el concepto como `Compra / Reposición: [Nombre del Perfume]`.
  - Acción en servidor: `createExpenseRecord` en `src/actions/sales.ts`.

### B. Dashboard Administrativo (`/admin`)
Ubicación: `src/app/admin/(panel)/page.tsx`
- Métricas de ventas del día, mes y totales.
- Tarjeta de **Ganancias de Venta Flash** para visualizar los márgenes netos obtenidos sin inventario.

### C. Pedidos y Colaboradores (`/admin/pedidos` y `/admin/colaboradores`)
- Confirmación de pedidos con generación automática de comisiones para colaboradores B2B.
- Descuento de colaborador aplicado inmediatamente al comprar en la tienda web con su código.
- Registro y auditoría de comprobantes en transferencias bancarias.

### D. Tienda Pública y Carrito (`/carrito`, `/catalogo`, `/`)
- Comprobante obligatorio cuando el cliente selecciona transferencia bancaria.
- Generación de pedidos con tokens efímeros de validación.
- Visualización de ofertas con porcentaje de descuento y precios tachados.

---

## 4. BLINDAJE DE CIBERSEGURIDAD IMPLEMENTADO

1. **Content Security Policy (CSP) y WebSockets**:
   - Configurado en `next.config.mjs` y reforzado dinámicamente en `src/middleware.ts`.
   - Directiva `connect-src`: `'self' https://*.supabase.co wss://*.supabase.co https://fmfcepxbpkrbpyivguni.supabase.co wss://fmfcepxbpkrbpyivguni.supabase.co wss: ws: https://api.telegram.org;`.
   - Soporte universal (incluyendo WebKit/Safari): la inclusión explícita del host de Supabase y los esquemas `wss:` y `ws:` previene el bloqueo de WebSockets por errores del parser de wildcards en Safari (`SecurityError: The operation is insecure`).
   - Unificación de configuración: se eliminó `next.config.js` redundante para consolidar en `next.config.mjs` tanto las reglas de `images.remotePatterns` como las `headers` de seguridad y `rewrites`.
2. **Cabeceras Defensivas HTTP**:
   - `X-Frame-Options: DENY` (Protección contra Clickjacking).
   - `X-Content-Type-Options: nosniff` (Anti-MIME Sniffing).
   - `Referrer-Policy: strict-origin-when-cross-origin`.
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
   - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (HSTS estricto).
   - `poweredByHeader: false` (Oculta información de tecnología).
3. **Control de Acceso y Roles en Middleware (`src/middleware.ts`)**:
   - Todas las rutas `/admin/*` (excepto `/admin/login`) exigen sesión activa.
   - Verificación directa en base de datos (`profiles.role`) para autorizar únicamente a roles válidos (`admin`, `manager`, `employee`, `staff`).
4. **Sanitización de Service Role en Server Actions (`src/actions/sales.ts`)**:
   - La clave `SUPABASE_SERVICE_ROLE_KEY` se sanea eliminando comillas dobles, simples y espacios residuales antes de instanciar el cliente administrativo de Supabase.

---

## 5. MAPA DE ARCHIVOS CLAVE
- `src/app/admin/(panel)/venta/page.tsx`: Vista principal de ventas POS, venta flash y registro de gastos.
- `src/actions/sales.ts`: Server Actions para procesar Venta Flash (`createFlashSaleOrder`) y registrar Egresos (`createExpenseRecord`).
- `src/components/admin/AdminShell.tsx`: Barra de navegación administrativa y nombres de secciones.
- `src/app/admin/(panel)/page.tsx`: Dashboard con tarjetas financieras.
- `src/middleware.ts`: Guardián de seguridad, roles, redirección de login y cabeceras CSP.
- `next.config.mjs`: Cabeceras globales de seguridad y configuración de Next.js.
- `src/lib/types.ts`: Definición de interfaces de TypeScript para pedidos, precios y productos.

---

## 6. VARIABLES DE ENTORNO REQUERIDAS
```env
NEXT_PUBLIC_SUPABASE_URL=https://<proyecto>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
TELEGRAM_BOT_TOKEN=<token>       # Opcional para alertas
TELEGRAM_CHAT_ID=<chat_id>       # Opcional para alertas
```

---

## 7. HISTORIAL DE COMMITS RECIENTES (REFERENCIA GIT)
- `ecbf52a`: `fix(security): permitir conexiones WebSocket wss://*.supabase.co en Content-Security-Policy connect-src`
- `b033efe`: `feat: renombrar a Crear venta / Gasto, agregar selector de pestañas Venta/Gasto y formulario de egresos`
- `ce0b08e`: `security: blindar checkout con tokens, aislar cliente admin, validar roles en middleware y sanear recibos`
- `335e97f`: `security: blindaje integral con cabeceras HTTP, verificacion en DB para Telegram y proteccion de datos`
- `4597b7f`: `security: blindar checkout, requerir sesion en ventas, escapar HTML en Telegram y validar subida de imagenes`
- `15395c5`: `fix: sanitizar clave service role y resolver error de headers en venta flash`
