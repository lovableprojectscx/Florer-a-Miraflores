# Registro de Actualizaciones — Florería Miraflores

Historial cronológico de mejoras, correcciones y despliegues en producción (`https://floreriamiraflores.com`).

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
