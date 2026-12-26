# Informe de Entrega Final, Herramientas y Arquitectura Web — Florería Miraflores

**Cliente:** Sofía / Florería Miraflores  
**Sitio web en producción:** `https://floreriamiraflores.com`  
**Última actualización:** 26 de diciembre de 2026  
**Responsable técnico:** Idenza (Jack Franklin)

---

## 1. Resumen Ejecutivo

Se entrega la plataforma e-commerce completa de **Florería Miraflores** en producción, incluyendo tienda pública optimizada para móvil y escritorio (19 rutas públicas), pasarela de pagos en línea (**Izipay** con confirmación automática de pago autorizado), panel de administración autogestionable (18 módulos), control de inventario/stock atómico, sistema de cupones de descuento, atribución comercial de vía de llegada (UTMs), analítica avanzada (**Google Analytics 4 + Meta Pixel + Meta Conversions API**) y blindaje de seguridad de grado producción.

---

## 2. Arquitectura Web e Infraestructura

```mermaid
flowchart LR
    U["Cliente (Móvil / Escritorio)"] --> CF["Cloudflare DNS + SSL + Edge Cache"]
    CF --> WK["Cloudflare Workers (TanStack Start SSR)"]
    WK --> SB["Supabase PostgreSQL + Auth + RLS"]
    WK --> EF["Supabase Edge Functions (Deno)"]
    U --> BN["Bunny CDN (Imágenes WebP)"]
    EF --> IZ["Izipay Krypton V4 + Webhook IPN"]
    EF --> MC["Meta Conversions API (CAPI)"]
    EF --> EM["Correo SMTP (pedidos@floreriamiraflores.com)"]
    U --> PX["Meta Pixel + Google Analytics 4"]
```

### 2.1 Dominio, DNS y Correo

| Componente | Proveedor / Valor actual | Detalle técnico |
|---|---|---|
| **Dominio principal** | `floreriamiraflores.com` | Redirección canónica 301 automática desde `www.floreriamiraflores.com` |
| **Registrador del dominio** | **Name.com** *(cuenta de Sofía)* | Renovación anual del dominio administrada en Name.com |
| **Gestión DNS y SSL** | **Cloudflare** | Nameservers activos: `justin.ns.cloudflare.com` y `paige.ns.cloudflare.com` |
| **Registro MX (Correo)** | `mail.floreriamiraflores.com` (Prioridad `0`) | Correo corporativo operativo (`pedidos@floreriamiraflores.com`) |
| **Registros TXT activos** | SPF de correo + Verificación Meta | `facebook-domain-verification=7s5sv7n0t410qzvzvd1dwulzez0s5s` (verificado) |
| **Seguridad HTTP** | Cloudflare Workers (`src/server.ts`) | HSTS (2 años + preload), CSP estricta, `X-Frame-Options: DENY`, `nosniff` |

### 2.2 Stack Tecnológico y Herramientas de Desarrollo (Verificado en `package.json`)

| Capa | Herramientas y versiones exactas | Rol en el sistema |
|---|---|---|
| **Framework Full-Stack & SSR** | **React 19.2**, **TanStack Start 1.168**, **TanStack Router 1.168**, **TanStack Query 5.83**, **Vite 7.3**, **TypeScript 5.8** | Renderizado SSR en Edge (Cloudflare Workers), enrutamiento tipado, caché de consultas y SEO dinámico |
| **Despliegue Edge** | **Cloudflare Workers** (`@cloudflare/vite-plugin 1.25`) | Hosting serverless global con caché Edge (`max-age=0, must-revalidate, s-maxage=300`) y purga instantánea vía `POST /api/admin/purge-cache` |
| **Estilos y Componentes UI** | **Tailwind CSS 4.2**, **Radix UI** (26 primitivos accesibles), **Lucide React 0.575**, **Embla Carousel 8.6**, **Recharts 2.15**, **Sonner 2.0**, **Vaul 1.1** | Diseño editorial responsive, accesibilidad, gráficos del Dashboard, carruseles, notificaciones y drawers |
| **Formularios, Estado y Fechas** | **Zustand 5.0**, **React Hook Form 7.71**, **Zod 3.24**, **React Day Picker 9.14**, **date-fns 4.1**, **React Markdown 10.1** | Carrito persistente, validación estricta de formularios, calendario visual cross-browser (`AdminDatePicker`) y contenido Markdown del blog |
| **Base de Datos y Backend** | **Supabase PostgreSQL**, **`@supabase/supabase-js 2.50`**, **Supabase Auth**, **Supabase Storage**, **Deno Edge Functions**, **Nodemailer 6.9.16** | Persistencia relacional, RLS, triggers anti-tampering, autenticación admin, almacenamiento y correos SMTP |
| **CDN y Optimización Visual** | **Bunny CDN** (`floreriamiraflores.b-cdn.net`), **Sharp 0.34** | Entrega global de imágenes WebP con variantes responsive (`480px`, `960px`, `1920px`) y carga diferida |
| **Testing y Calidad de Código** | **Vitest 5.0**, **Testing Library React 16.3**, **Playwright 1.64**, **ESLint 9.32**, **Prettier 3.7** | Pruebas unitarias (329), E2E multi-dispositivo (14), suite RLS en vivo (19) y validación estática continua |

### 2.3 Base de Datos, Migraciones y Seguridad

| Capa | Tecnología / Detalle |
|---|---|
| **Base de Datos** | **Supabase (PostgreSQL)** — Proyecto `sdrkiomeesoctsxeidmu` (`https://sdrkiomeesoctsxeidmu.supabase.co`) |
| **Migraciones SQL** | **29 migraciones versionadas** en `docs/sql/` (`001` a `029-pedidos-pago-y-origen.sql`) + 3 scripts de diagnóstico |
| **Tablas principales** | `productos`, `categorias`, `pedidos`, `cupones`, `distritos`, `banners`, `colecciones_home`, `ocasiones_home`, `tags`, `testimonios`, `recuerdos`, `blog_posts`, `popup`, `suscriptores`, `reclamaciones`, `paginas_legales`, `config`, `admins` |
| **Seguridad RLS** | **Row Level Security (RLS)** activa en el 100% de tablas. Visitantes anónimos solo leen catálogo público y crean pedidos/reclamaciones; solo cuentas registradas en `public.admins` pueden administrar |
| **Blindaje Anti-Tampering** | Trigger PostgreSQL `pedidos_integridad_y_precios()` (`SECURITY DEFINER`): recalcula precios reales desde BD (ofertas, variantes, cupones y delivery), valida stock disponible, fuerza estado inicial `pendiente` y limpia cualquier intento anónimo de inyectar datos de pago autorizado (`029`) |
| **Descuento atómico de stock** | Función SQL idempotente `descontar_stock_pedido(uuid)` (`SECURITY DEFINER`) con marca `stock_descontado_at` |

### 2.4 Supabase Edge Functions en Producción (5 funciones activas)

| Edge Function | Versión | Propósito |
|---|---|---|
| `create-izipay-payment` | Activa | Genera el `formToken` oficial de Izipay leyendo el monto real del pedido directamente desde BD |
| `verify-izipay-payment` | **v24** | Valida firma **HMAC-SHA256**, extrae marca de tarjeta/últimos 4/código bancario (`AUTHORISED`), descuenta stock atómicamente, dispara Meta CAPI y envía correo de pago autorizado |
| `izipay-webhook` | **v24** | Recibe notificaciones **IPN** server-to-server de Izipay con la misma extracción de pago, stock, Meta CAPI y correo idempotente (respaldo si el cliente cierra la ventana tras pagar) |
| `send-order-email` | **v15** | Envía correo transaccional en dos modos: registro inicial y **`✅ Pago autorizado`** (idempotente con `correo_pago_enviado_at`, SMTP aislado para admin y cliente, incluye tarjeta, autorización y vía de llegada) |
| `meta-capi` | **v5** | Envía evento `Purchase` server-side a **Meta Conversions API** con hash SHA-256 de datos del cliente y deduplicación por `event_id = FM-XXXXXX` |

### 2.5 Automatización CI/CD, Convertidor WebP, Migración SEO 301 y Scripts

| Capacidad | Archivos / Herramientas | Qué hace en producción |
|---|---|---|
| **CI/CD con GitHub Actions** | `.github/workflows/verify.yml` (Node.js 22 en `ubuntu-latest`) | En cada `push` a `master`/`main`/`fase-**` y Pull Request ejecuta automáticamente `npm run verify`: **ESLint + TypeScript (`tsc --noEmit`) + Vitest (329 tests) + `vite build` + `postbuild.js`** |
| **Convertidor WebP automático** | `src/lib/image-optimizer.ts`, `src/lib/image-utils.ts`, `src/components/ResponsiveImage.tsx` | Al subir fotos JPG/PNG desde `/admin`, las redimensiona y convierte automáticamente a **WebP** en el navegador (Canvas API) antes de subirlas a Supabase Storage, sirviendo variantes `480px`/`960px`/`1920px` vía **Bunny CDN** |
| **Redirecciones SEO 301 (WordPress → Nueva Web)** | `src/lib/legacy-redirects.ts` + `src/server.ts` | Redirige permanentemente (`301`) URLs históricas de WordPress/WooCommerce (`/producto-categoria/*`, `/category/*`, `/tag/*`, `/wp-sitemap.xml`) a las rutas canónicas actuales para conservar el posicionamiento en Google sin errores 404 |
| **Sitemap y Postbuild automático** | `src/lib/sitemap.ts`, `scripts/generate-sitemap.mjs`, `scripts/postbuild.js` | Genera y actualiza `/sitemap.xml` dinámicamente con productos, categorías, blog y recuerdos |
| **Scripts de Optimización y Carga** | `scripts/generar-miniaturas.mjs`, `generar-miniaturas-recuerdos.mjs`, `saneamiento-storage-egress.mjs`, `verificar-imagenes.mjs`, `load-test.mjs` | Generación masiva de miniaturas WebP con **Sharp 0.34**, saneamiento de Storage para reducir egress, auditoría de imágenes rotas/pesadas y pruebas de carga |
| **Worker Edge y Manejo de Errores** | `wrangler.jsonc` (`floreria-miraflores`, `nodejs_compat`), `src/lib/error-capture.ts`, `src/lib/error-page.ts` | Ejecución SSR en Cloudflare Workers con captura controlada de errores y páginas de error seguras sin filtrar trazas |

---

## 3. Alcance Completo de Funcionalidades Entregadas

### 3.1 Tienda Pública (`https://floreriamiraflores.com` — 19 rutas)
- **Catálogo y navegación:** Home editable (banners desktop/móvil 4K, ocasiones, colecciones, novedades, recuerdos, reseñas verificadas), buscador, filtros por categoría/subcategoría/tag, blog editorial (`/blog`), paginación incremental y URLs amigables (`/producto/<slug>`, `/categoria/<slug>`).
- **Ficha de producto:** Galería cuadrada 1:1, soporte para **precio regular + precio oferta (% OFF)**, **variantes editables** (precio y SKU propios), **delivery gratis por producto o monto mínimo**, cuenta regresiva de corte para entrega el mismo día (hora Lima), **estado Agotado** automático y barra fija inferior sincronizada en móvil y tablet.
- **Checkout, Pagos y Atribución:** Carrito persistente, campo obligatorio **"Nombre y apellido de quien recibe"**, opción de **envío anónimo**, motor configurable de horarios/días bloqueados, **cupones de descuento**, pasarela **Izipay SmartForm (tarjetas de crédito y débito)**, captura automática *first-touch* de **vía de llegada** (`src/lib/attribution.ts` → UTMs, `fbclid`, `gclid`, `referrer`) y respaldo directo por WhatsApp.
- **Páginas legales y cumplimiento:** Libro de Reclamaciones digital con correlativo automático, Términos y Condiciones, Política de Privacidad y Cambios y Devoluciones (editables desde el panel) + aviso de consentimiento de cookies.

### 3.2 Panel Administrador (`https://floreriamiraflores.com/admin-login` — 18 módulos)
- **Dashboard (`/admin/dashboard`):** Métricas de ventas, pedidos y catálogo con gráficos interactivos.
- **Productos (`/admin/productos`):** CRUD completo, buscador ancho completo por nombre/SKU/slug, columna independiente **SKU**, botón **Generar SKUs** masivo (solo vacíos, sin alterar existentes), **control de stock** (*Stock ilimitado bajo pedido* para flores o *cantidad numérica* con descuento automático para regalos), carga masiva de imágenes y **Exportar CSV** (*Sin imágenes* o *Con URLs de imágenes*).
- **Pedidos (`/admin/pedidos`):** Flujo completo (`Recibido → Pagado → En preparación → En camino → Entregado / Cancelado`), nuevo bloque **«PAGO Y VÍA DE LLEGADA»** (estado autorizado, marca/últimos 4 de tarjeta, código de operación Izipay y canal/campaña de origen), detalle de destinatario/envío anónimo, botón WhatsApp y exportación CSV con las 5 columnas de pago y origen.
- **Cupones (`/admin/cupones`):** Porcentaje, monto fijo o delivery gratis, compra mínima, tope máximo, límites de uso globales y por cliente, vigencia en hora Lima con calendario visual cross-browser (`AdminDatePicker` compatible con Safari Mac, iOS y Chrome) y restricción por categorías.
- **Gestión total de contenido (14 módulos adicionales):** Categorías, Banners, Colecciones Home, Ocasiones, Tags, Blog, Testimonios/Reseñas, Recuerdos, Popup promocional, Suscriptores, Distritos y tarifas de delivery, Reclamaciones, Páginas Legales y Configuración general (con purga automática de caché al guardar y acceso directo deep-link tras login).

### 3.3 Analítica, Publicidad y SEO
- **Meta Pixel (`1571387174798452`) + Meta Conversions API (CAPI):** 100% en producción (código de prueba retirado el 23/12/2026). Mide el embudo completo en `PEN` (`PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Contact`, `Purchase` deduplicado navegador + servidor), con dominio verificado en Meta y persistencia `_fbc` de 90 días para iOS/Safari.
- **Google Analytics 4 (GA4):** Seguimiento de navegación y embudo e-commerce respetando el banner de cookies.
- **SEO Técnico y GEO Lima:** Metadatos dinámicos, Open Graph para WhatsApp/redes, `sitemap.xml` dinámico y datos estructurados **Schema.org** (`Florist`, `Product`, `Offer`, `BreadcrumbList`).

---

## 4. Cuadro de Cuentas y Accesos

> [!IMPORTANT]
> Por seguridad, las contraseñas **no se almacenan** en este documento técnico dentro del repositorio. Compartir las credenciales únicamente por canal privado al momento de la entrega.

### 4.1 Cuentas propias de Sofía (integradas y operativas)

| Plataforma | Enlace de acceso | Usuario / Referencia | Estado |
|---|---|---|---|
| **Name.com** (Dominio) | `https://www.name.com/` | Cuenta titular de Sofía (`floreriamiraflores.com`) | ✅ DNS apuntando a Cloudflare |
| **Izipay — Back Office Vendedor** | `https://secure.micuentaweb.pe/vads-merchant/` | Comercio `500054849` *(tarjetas crédito/débito)* | ✅ Conectado en producción |
| **Meta Business / Pixel + CAPI** | `https://business.facebook.com/` | Pixel `1571387174798452` *(junto con Gerardo)* | ✅ Dominio verificado y CAPI en vivo |
| **Correo corporativo (Webmail)** | `https://mail.floreriamiraflores.com` *(Roundcube)* | `pedidos@floreriamiraflores.com` | ✅ Alertas de pedido y pago autorizado activas |

### 4.2 Accesos nuevos entregados a Sofía

| Plataforma | Enlace de acceso | Usuario | Contraseña |
|---|---|---|---|
| **Panel Administrador Web** | `https://floreriamiraflores.com/admin-login` | `pedidos@floreriamiraflores.com` | `[Compartida por privado]` |
| **Google Analytics 4 (GA4)** | `https://analytics.google.com/` | `[Correo Google de Sofía]` | Acceso con su cuenta Google |

### 4.3 Infraestructura técnica administrada por Idenza

| Servicio | Función | Enlace / Referencia |
|---|---|---|
| **Cloudflare** | DNS, SSL, Cloudflare Workers y Edge Cache | `https://dash.cloudflare.com/` (`justin` / `paige.ns.cloudflare.com`) |
| **Supabase** | Base de datos PostgreSQL, Auth, Storage y 5 Edge Functions | Proyecto `sdrkiomeesoctsxeidmu` |
| **Bunny CDN** | Optimización y distribución de imágenes WebP | `floreriamiraflores.b-cdn.net` *(prepago, mínimo \$1 USD/mes)* |
| **GitHub** | Repositorio privado de código fuente y control de versiones | `lovableprojectscx/Florer-a-Miraflores` (`master`) |

---

## 5. Garantía de Calidad y Pruebas Verificadas (Actualizado al 26/12/2026)

Todo el sistema fue verificado con pruebas automatizadas y auditoría en vivo post-despliegue:

- **Pruebas unitarias e integración (Vitest):** 47 archivos · **329 / 329 tests aprobados** (precios, ofertas, variantes, cupones, stock, atribución UTM, CSV, Meta Pixel, CAPI, caché Edge y calendario cross-browser).
- **Pruebas de seguridad en vivo (RLS):** **19 / 19 tests aprobados** directamente contra Supabase producción (`sdrkiomeesoctsxeidmu`) tras aplicar la migración `029`.
- **Pruebas End-to-End (Playwright):** **14 / 14 tests aprobados** en móvil, tablet (`768×1024`), laptop (`900×768`) y escritorio (`1440px`) sobre catálogo, carrito, checkout, atribución UTM, cupones y `/admin`.
- **Verificación en vivo con capturas reales:** Recorrido completo en `https://floreriamiraflores.com` y sesión real en `/admin/pedidos` con **0 errores de consola** y **0 respuestas HTTP `4xx`/`5xx`** (evidencia visual en `docs/Informe-Antes-y-Despues-Floreria-Miraflores.pdf`).

---

## 6. Mantenimiento y Recomendaciones Operativas

- **Bunny CDN (`floreriamiraflores.b-cdn.net`):** Modelo prepago (*pay-as-you-go*, mínimo \$1 USD/mes; consumo actual ~5 GB / \$0.18 al mes). Mantener saldo recargado o *Auto-Recharge* activo en `dash.bunny.net/account/billing` para que las imágenes nunca se pausen.
- **Cuota de Supabase:** Antes de picos altos de tráfico (San Valentín, Día de la Madre), revisar **Billing / Usage** en Supabase (`sdrkiomeesoctsxeidmu`) para evaluar el plan Pro si el tráfico supera la cuota gratuita.
- **Renovación anual:** Mantener activa la renovación del dominio `floreriamiraflores.com` en **Name.com** y del servicio de correo corporativo.
