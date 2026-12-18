# Integración de Meta Pixel (Facebook Pixel)

**Dominio:** `https://floreriamiraflores.com`  
**Pixel ID oficial:** `1571387174798452` (configurable vía `VITE_META_PIXEL_ID`)  
**Módulo principal:** [`src/lib/meta-pixel.ts`](../../src/lib/meta-pixel.ts)

---

## 1. Arquitectura y Privacidad

- **Solo producción:** el Pixel únicamente se inicializa en `floreriamiraflores.com` y `www.floreriamiraflores.com`; entornos locales (`localhost`) y previews (`*.workers.dev`, `*.vercel.app`) no disparan tráfico basura a Meta.
- **Exclusión de panel privado:** cualquier ruta `/admin`, `/admin/*` o `/admin-login` queda bloqueada.
- **Consentimiento:** respeta la preferencia guardada en `localStorage` (`fm_ga4_consent`). Si el usuario elige *"Solo esenciales"*, se llama a `fbq('consent', 'revoke')` y no se envían eventos.
- **Rendimiento móvil:** `https://connect.facebook.net/en_US/fbevents.js` se inyecta de forma diferida (`async`) tras la hidratación para no afectar LCP ni Core Web Vitals.
- **Content-Security-Policy (CSP):** [`src/server.ts`](../../src/server.ts) autoriza:
  - `script-src`: `https://connect.facebook.net`
  - `img-src`: `https://www.facebook.com`
  - `connect-src`: `https://www.facebook.com https://connect.facebook.net`

---

## 2. Eventos Estándar Instrumentados (Moneda `PEN`)

| Evento Meta | Dónde se dispara | Payload enviado |
|---|---|---|
| `PageView` | [`AnalyticsConsentBanner.tsx`](../../src/components/AnalyticsConsentBanner.tsx) en cada navegación SPA | Deduplicado por ruta sanitizada (excluye `/admin*`). |
| `ViewContent` | [`ProductDetailView.tsx`](../../src/components/ProductDetailView.tsx) al abrir una ficha | `content_ids`, `content_name`, `content_type: "product"`, `content_category`, `value`, `currency: "PEN"`. |
| `AddToCart` | [`cart.ts`](../../src/store/cart.ts) (`agregarItem`) | `content_ids`, `content_name`, `content_type: "product"`, `contents`, `value`, `currency: "PEN"`. Cubre Home, Novedades, Catálogo, Ficha y Recuerdos. |
| `InitiateCheckout` | [`checkout.tsx`](../../src/routes/checkout.tsx) al entrar al checkout | `content_ids`, `contents`, `num_items`, `value` (subtotal), `currency: "PEN"`. |
| `Contact` | [`checkout.tsx`](../../src/routes/checkout.tsx) al hacer clic en WhatsApp | `content_name`, `content_ids`, `value`, `currency: "PEN"`. |
| `Purchase` | [`confirmacion.tsx`](../../src/routes/confirmacion.tsx) **solo cuando `pagado=1` (pago aprobado con Izipay)** | `content_ids`, `contents`, `num_items`, `value` (total), `currency: "PEN"` + `{ eventID: "FM-XXXXXX" }` deduplicado en memoria (listo para deduplicación futura con Conversions API / CAPI). |

---

## 3. Verificación y Pruebas

- **Pruebas unitarias:** [`tests/unit/meta-pixel.test.ts`](../../tests/unit/meta-pixel.test.ts) cubre validación de Pixel ID, bloqueo en hosts no productivos, exclusión de `/admin*`, consentimiento `denied`/revocación, deduplicación de `PageView` y `Purchase` (`eventID`), y todos los eventos e-commerce en `PEN`.
- **Verificación CSP:** [`tests/unit/cloudflare-server-headers.test.ts`](../../tests/unit/cloudflare-server-headers.test.ts) certifica que `connect.facebook.net` y `www.facebook.com` figuran en la cabecera `Content-Security-Policy`.
- **Verificación en vivo:** instalar la extensión **Meta Pixel Helper** en Chrome y recorrer `https://floreriamiraflores.com` → ficha de producto → agregar al carrito → checkout → confirmación.
