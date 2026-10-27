# INFINITE PLATFORM — MANUAL MAESTRO DE TRASPASO Y ARQUITECTURA EMPRESARIAL SAAS

Este documento contiene el historial técnico completo, arquitectura multiempresa, modelo de datos, seguridad, módulos y diseño implementados en **Infinite Platform** (anteriormente Infinite Smells).

---

## 1. RESUMEN GENERAL DEL PROYECTO
* **Nombre de la Plataforma**: Infinite Platform (E-Commerce y Suite Empresarial SaaS Multiempresa).
* **Tienda Pública de Fragancias**: Infinite Smells (Catálogo de clientes y checkout público).
* **Stack Tecnológico**:
  * **Framework**: Next.js 14.2.15 (App Router, Server Actions, TypeScript).
  * **Base de Datos & Auth**: Supabase (PostgreSQL, Realtime WebSockets, Storage, Auth con RBAC multinivel).
  * **Estilos**: Tailwind CSS, Lucide Icons, Sistema Liquid Glass.
  * **Despliegue**: Vercel (`main` branch conectada a producción).
  * **Notificaciones**: Telegram Bot API y enlaces automatizados de WhatsApp.

---

## 2. ARQUITECTURA MULTIEMPRESA & SEGURIDAD DE ACCESO (TENANT ISOLATION)

### Principios Fundamentales
* **Aislamiento por `company_id`**: Toda entidad de negocio (`stores`, `products`, `orders`, `inventory`, `customers`, `suppliers`, `expenses`, `cash_shifts`, `audit_logs`) está vinculada de manera estricta a una empresa tenant.
* **Super Administrador de Plataforma**: Administra empresas, asigna planes de suscripción y controla la activación modular por empresa mediante el **Centro de Control SaaS** (`/super-admin`).
* **Protección Backend en Profundidad**: Ocultar un botón o menú NO es un permiso. El middleware de Next.js y los Server Actions validan el acceso tanto a nivel de sesión como de rol y empresa antes de procesar cualquier transacción.
* **Content Security Policy (CSP)**:
  - Directiva `connect-src` ampliada con `wss:`, `ws:`, `https://*.supabase.co`, `wss://*.supabase.co` y el host exacto del proyecto para garantizar soporte universal sin bloqueos de WebSockets en WebKit/Safari.

---

## 3. IDENTIDAD VISUAL & BLOQUEOS DE INTERFAZ ESTRICTOS

### A. Ecosistema Administrativo: Liquid Glass Design System
* **Paleta**: `Dark Green (#07130b)` + `Olive (#434d29, #6f7f3f)` + `Black (#0c0e08)` + `Cream (#faf7f0, #f4efe3)`.
* **Superficies**: Tarjetas translúcidas con `backdrop-blur-2xl`, bordes suaves (`border-white/10`), iluminación ambiental tenue y sombras profundas (`shadow-lift`).
* **Tipografía**: Combinación editorial de Serif (*Cormorant Garamond*) para encabezados y Sans-Serif limpia (*Inter*) para datos y tablas.

### B. Bloqueo Absoluto 1 — Inicio de Sesión (`/admin/login`)
* **Conservación 100%**: Composición, estructura, campos, botones OAuth de Google/Apple, sombras y fondos mantenidos intactos.
* **Único cambio aplicado**: Actualización de la marca en el subtítulo: *"Solo para el equipo autorizado de Infinite Platform."*

### C. Bloqueo Absoluto 2 — Catálogo / Tienda de Clientes (`/(site)/*`)
* **Conservación 100%**: Se mantiene intacta la identidad visual premium de **Infinite Smells** para los clientes finales (Home, Catálogo, Ficha de Producto y Carrito).
* **Extensión Orgánica**: Nueva ruta `/vendedor/[code]` para atribuir clientes a vendedores externos sin alterar el diseño de la tienda.

---

## 4. INVENTARIO DE MÓDULOS DE INFINITE PLATFORM

| Módulo | Ruta | Descripción | Acceso Mínimo |
| :--- | :--- | :--- | :--- |
| **Dashboard** | `/admin` | Métricas operativas, ventas del día, KPIs y gráficos | Empleado |
| **Crear Venta / Gasto** | `/admin/venta` | POS de mostrador, Modo Venta Flash y formulario de egresos | Empleado |
| **Pedidos** | `/admin/pedidos` | Bandeja omnicanal de pedidos web, POS y flash con comprobantes | Empleado |
| **Inventario** | `/admin/inventario` | Matriz de stock por sucursal, alertas de stock bajo y ajustes | Empleado |
| **Productos** | `/admin/productos` | Catálogo maestro de fragancias, SKUs, imágenes y precios | Empleado |
| **Compras & Proveedores** | `/admin/compras` | Directorio de proveedores, órdenes de compra y recepción | Gerente |
| **Caja & Turnos** | `/admin/caja` | Apertura, arqueo, entradas/salidas de efectivo y cierre | Empleado |
| **Clientes & CRM** | `/admin/clientes` | Perfiles de clientes, historial de consumo y cupones | Empleado |
| **Cuentas por Cobrar** | `/admin/creditos` | Facturas a crédito, plazos de vencimiento y abonos | Empleado |
| **Colaboradores & B2B** | `/admin/colaboradores` | Vendedores, revendedores, stock en consignación y comisiones | Gerente |
| **Ofertas & Precios** | `/admin/ofertas` | Descuentos temporales y precios promocionales tachados | Gerente |
| **Cupones de Descuento**| `/admin/descuentos` | Gestión de códigos de descuento promocionales | Gerente |
| **Categorías** | `/admin/categorias` | Familias olfativas, marcas y clasificaciones | Gerente |
| **Sucursales** | `/admin/puntos-de-venta`| Administración de tiendas físicas y almacenes online | Administrador |
| **Personal** | `/admin/usuarios` | Aprobación de cuentas y asignación de sucursales | Administrador |
| **Roles & Permisos** | `/admin/roles` | Matriz visual de permisos RBAC y restricciones sensibles | Administrador |
| **Reportes Financieros** | `/admin/reportes` | Estado de resultados, ventas por canal y exportación CSV | Gerente |
| **Centro de Auditoría** | `/admin/auditoria` | Bitácora inmutable de eventos críticos con diff de valores | Administrador |
| **Configuración** | `/admin/configuracion` | Parámetros del negocio, WhatsApp, envíos y mantenimiento | Administrador |
| **Centro de Control SaaS**| `/super-admin` | Gestión global de empresas, suscripciones y switches on/off | Super Admin |

---

## 5. MIGRACIÓN SQL Y MODELO DE DATOS

El archivo de migración principal se encuentra en:
`supabase/migrations/20260927_multi_tenant_saas.sql`

Incluye:
1. `companies` y `saas_plans` con empresa inicial y planes predeterminados.
2. `company_features` con switches on/off de módulos por empresa.
3. `roles` y `role_permissions` con matriz de privilegios y control de información sensible (`view_cost`, `view_profit`, `view_cash`, `view_other_employees`).
4. `suppliers`, `purchase_orders` y `purchase_order_items` para compras.
5. `expenses` formal desacoplada de `orders`.
6. `cash_shifts` y `cash_movements` para auditoría de caja.
7. `audit_logs` para trazabilidad inmutable.
8. Columnas `company_id` con valor por defecto vinculadas a la empresa existente para evitar pérdida o corrupción de datos existentes.
