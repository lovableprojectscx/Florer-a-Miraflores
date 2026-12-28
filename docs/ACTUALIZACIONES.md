# Registro de Actualizaciones — Florería Miraflores

Historial cronológico de mejoras, correcciones y despliegues en producción (`https://floreriamiraflores.com`).

---

## 2026-12-28 — Descripción SEO Editable por Categoría y Subcategoría (`RF-125`, Migración `030`)

- **Migración SQL (`docs/sql/030-categorias-descripcion.sql`):** nueva columna opcional `descripcion text` en `public.categorias` (retrocompatible, `NULL` por defecto, RLS intacta).
- **Panel Admin (`/admin/categorias`):** campo **«Descripción SEO (opcional)»** (hasta 1200 caracteres) al crear/editar categorías y subcategorías, columna `Descripción` en exportación CSV y purga automática de caché al guardar.
- **Tienda pública (`/categoria/$slug` y `/categoria/$slug/$sub`):** bloque editorial superior (`CategoryDescription`) debajo del `H1` y antes de los productos con recorte inteligente **«Ver más / Ver menos»** en textos largos (mantiene 100% del contenido en el DOM SSR para Google sin empujar los productos en móvil), `<meta name="description">`, `og:description` y Schema.org `CollectionPage` automáticos.
- **Documentación y pruebas:** [SDD-DESCRIPCION-CATEGORIAS-SEO.md](./arquitectura/SDD-DESCRIPCION-CATEGORIAS-SEO.md), `BASE-DE-DATOS.md`, `REQUISITOS-FUNCIONALES.md` y 7 nuevos tests en `tests/unit/category-description.test.tsx` (336/336 Vitest en verde).

---

## 2026-12-24 — Confirmación de Pago Autorizado, Medio de Pago y Canal de Origen (`e39682b`, `2307600`)

- **Migración SQL (`docs/sql/029-pedidos-pago-y-origen.sql`):** nuevas columnas en `pedidos` (`pago_metodo`, `pago_estado_detalle`, `pago_autorizacion`, `pago_autorizado_at`, `correo_pago_enviado_at`, `canal_origen`, `utm_source`, `utm_medium`, `utm_campaign`) y protección anti-tampering en el trigger `pedidos_integridad_y_precios()` contra escritura por `anon`.
- **Extracción Izipay + Correo de Pago Autorizado:** `verify-izipay-payment` v24 e `izipay-webhook` v24 extraen marca de tarjeta, últimos 4 dígitos, estado `AUTHORISED` y código de autorización bancaria, y disparan en segundo plano (`EdgeRuntime.waitUntil`, timeout 15s) `send-order-email` v15 (`mode: "pago_autorizado"`, idempotente con `correo_pago_enviado_at` y envíos SMTP aislados para admin y cliente).
- **Atribución First-Touch (`src/lib/attribution.ts`):** captura automática de UTMs, `fbclid`, `gclid` y `document.referrer` traducida a `canal_origen` legible (`Meta Ads · Instagram`, `Google Ads`, `Web directa`, etc.).
- **Panel `/admin/pedidos` y CSV:** nuevo bloque **«Pago y Origen»**, manejo correcto de pedidos `cancelado` y 5 nuevas columnas en exportación CSV.
- **Documentación e Informe:** [SDD-CONFIRMACION-PAGO-Y-ORIGEN.md](./arquitectura/SDD-CONFIRMACION-PAGO-Y-ORIGEN.md) e [INFORME-ANTES-Y-DESPUES-2026-12-24.md](./INFORME-ANTES-Y-DESPUES-2026-12-24.md).

---

## 2026-12-22 — Auditoría UX, SKUs Masivos, Caché en Vivo y Deep-Link Admin (`adeb231`, `f6f8c3b`)

- **Barra fija de compra (`ProductDetailView`):** muestra siempre el precio vigente (`precio_oferta` o variante seleccionada) con precio regular tachado, nombre de variante y estado **Agotado** cuando el stock es `0`, más `pb-20 lg:pb-0` para no cubrir el footer.
- **Botones flotantes WhatsApp y Teléfono:** corregido solapamiento en tablet (`768×1024`) y laptop chica (`900×768`) usando `cn()` + `bottom-24 sm:bottom-24 lg:bottom-6` (~28 px de margen libre sobre «Comprar ahora»).
- **Generación masiva de SKUs (`/admin/productos`):** botón **Generar SKUs (N)** con modal de confirmación, progreso en lotes de 20 y protección SQL `.or("sku.is.null,sku.eq.")` para asignar códigos únicos solo a productos vacíos sin alterar SKUs existentes.
- **Caché de páginas y purga instantánea:** `Cache-Control` HTML actualizado a `public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400` (elimina el caché de 4 h en navegador) + endpoint autenticado `POST /api/admin/purge-cache` (verificado con `public.admins.user_id` y protección same-origin) disparado automáticamente al guardar desde el Admin.
- **Acceso directo `/admin/*`:** abrir `/admin/config` (o cualquier ruta del admin) preserva `?redirect=/admin/...` al pasar por `/admin-login` (con protección anti open-redirect y `replace: true`).
- **Informe detallado:** [INFORME-AUDITORIA-Y-MEJORAS-2026-12-22.md](./INFORME-AUDITORIA-Y-MEJORAS-2026-12-22.md).

---

## 2026-12-20 — Calendario Visual Cross-Browser en Panel Admin (`d6984b9`, `ab17274`, `364c8fb`)

- **Componente compartido `AdminDatePicker`:** reemplaza todos los `<input type="date">` nativos del Panel Admin por un calendario visual en español (`Popover` + `Calendar` con `date-fns/locale/es`), eliminando el bug de Safari macOS (*texto fantasma + "Valor no válido"*).
- **Pantallas migradas:** `/admin/cupones`, `/admin/config`, `/admin/popup` y `/admin/testimonios`.
- **Guardrail de regresión:** `tests/unit/admin-date-picker.test.tsx` impide reintroducir `type="date"` en `src/routes/admin/*`.
- **Documentación:** [ADMIN-DATE-PICKER.md](./arquitectura/ADMIN-DATE-PICKER.md).

---

## 2026-12-19 — Control de Stock Atómico y Mejoras en `/admin/productos` (`1222610`)

- **Control de Stock (`docs/sql/028-productos-stock.sql`):** `productos.stock` (`NULL` = ilimitado bajo pedido para flores; `>= 1` = inventario limitado; `0` = Agotado), validación anti-sobreventa en trigger `pedidos_integridad_y_precios()` y descuento atómico idempotente `descontar_stock_pedido(uuid)` en `verify-izipay-payment` v22, `izipay-webhook` v22 y `/admin/pedidos`.
- **Tienda pública:** badges **Agotado**, botones deshabilitados en `0`, tope de cantidad según stock disponible y `OutOfStock` en Schema.org.
- **Panel `/admin/productos`:** buscador a ancho completo (nombre, SKU, SKU de variantes y slug), columna independiente **SKU**, columna **Stock** y menú **Exportar CSV** con opción **Sin imágenes** y **Con URLs de imágenes**.
- **Meta Pixel `ViewContent`:** orden garantizado `init → PageView → ViewContent` en cargas directas a fichas de producto.

---

## 2026-12-18 — Meta Pixel + Meta Conversions API (CAPI) y Hardening (`e63720c`, `a7185f6`)

- **Meta Pixel (`1571387174798452`):** embudo completo en `PEN` (`PageView` SPA, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Contact`, `Purchase` deduplicado con `eventID = FM-XXXXXX`), persistencia `_fbc` por 90 días y CSP actualizada (`connect.facebook.net`, `www.facebook.com`, `form-action`).
- **Meta CAPI server-side:** Edge Function `meta-capi` v5 (hash SHA-256 PII, auth por header `Authorization: Bearer`, `timingSafeEqualStr`, `EdgeRuntime.waitUntil()` en `verify-izipay-payment` e `izipay-webhook`), migraciones `021` y `027`, y verificación de dominio TXT en Cloudflare.
- **Documentación:** [META-PIXEL.md](./arquitectura/META-PIXEL.md).
