# Documentación — Florería Miraflores

Índice organizado de la documentación técnica, operativa y de base de datos del proyecto.

## Estructura

- **`docs/INFORME-ENTREGA-FINAL-SOFIA.md`** — Informe ejecutivo de entrega final, arquitectura web (DNS, BD, CDN, Edge Functions), cuadro de cuentas y guía operativa para Sofía.
- **`docs/ACTUALIZACIONES.md`** — Registro cronológico de actualizaciones y despliegues en producción.
- **`docs/INFORME-AUDITORIA-Y-MEJORAS-2026-12-22.md`** — Informe técnico de auditoría UX, SKUs masivos, caché y deep-link admin.
- **`docs/EXPORTACION-ADMIN-CSV.md`** y **`docs/UI-POLISH-FIXES.md`** — Documentación de exportación CSV y pulido visual.
- **`docs/arquitectura/`** — Documentación técnica del sistema:
  - `ARQUITECTURA.md` — Stack (TanStack Start, React 19, Vite, Tailwind, Cloudflare Workers, Supabase, Bunny CDN).
  - `BASE-DE-DATOS.md` — Esquema PostgreSQL y relaciones.
  - `SEGURIDAD.md` — Políticas RLS, anti-tampering de precios, CSP y hardening.
  - `INTEGRACION-IZIPAY.md` — Pasarela Krypton V4, 3 Edge Functions HMAC-SHA256 y failover WhatsApp.
  - `META-PIXEL.md` — Meta Pixel (`1571387174798452`) + Meta Conversions API (CAPI) deduplicado.
  - `SDD-CONFIRMACION-PAGO-Y-ORIGEN.md` — Confirmación automática de pago autorizado (Izipay), detalle de medio de pago y vía de llegada del cliente.
  - `ADMIN-DATE-PICKER.md` — Calendario visual cross-browser en Panel Admin (fix Safari macOS).
  - `REQUISITOS-FUNCIONALES.md` — Alcance funcional de la tienda y panel admin.
  - `TESTING.md` — Pruebas unitarias (Vitest), RLS y E2E (Playwright).
- **`docs/guias/`** — Guías operativas del panel administrador y despliegue:
  - `GUIA-BANNERS-MOVIL.md`, `GUIA-PANEL-BLOG.md`, `GUIA-PANEL-CATEGORIAS.md`, `GUIA-PANEL-TESTIMONIOS.md`.
  - `CHECKLIST-MANUAL-LANZAMIENTO.md`, `CHECKOUT-TEMPORAL-WHATSAPP.md`.
- **`docs/sql/`** — Migraciones SQL numeradas (`001` a `028`).
- **`docs/brand/`** — Activos de marca, logos y tokens de diseño actuales.
