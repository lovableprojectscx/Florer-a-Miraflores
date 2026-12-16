# Documentación — Florería Miraflores

Índice organizado de la documentación técnica, operativa y de base de datos del proyecto.

## Estructura

- **`docs/arquitectura/`** — Documentación técnica del sistema:
  - `ARQUITECTURA.md` — Stack (TanStack Start, React 19, Vite, Tailwind, Vercel, Supabase, Bunny CDN).
  - `BASE-DE-DATOS.md` — Esquema PostgreSQL y relaciones.
  - `SEGURIDAD.md` — Políticas RLS, anti-tampering de precios, CSP y hardening.
  - `INTEGRACION-IZIPAY.md` — Pasarela Krypton V4, 3 Edge Functions HMAC-SHA256 y failover WhatsApp.
  - `REQUISITOS-FUNCIONALES.md` — Alcance funcional de la tienda y panel admin.
  - `TESTING.md` — Pruebas unitarias (Vitest), RLS y E2E (Playwright).
- **`docs/guias/`** — Guías operativas del panel administrador y despliegue:
  - `GUIA-BANNERS-MOVIL.md`, `GUIA-PANEL-BLOG.md`, `GUIA-PANEL-CATEGORIAS.md`, `GUIA-PANEL-TESTIMONIOS.md`.
  - `CHECKLIST-MANUAL-LANZAMIENTO.md`, `CHECKOUT-TEMPORAL-WHATSAPP.md`.
- **`docs/sql/`** — Migraciones SQL numeradas (`001` a `018`).
- **`docs/brand/`** — Activos de marca, logos y tokens de diseño actuales.
