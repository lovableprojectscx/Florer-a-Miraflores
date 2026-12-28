-- ============================================================================
-- Migración 030: Descripción SEO editable por categoría y subcategoría
-- Fecha: 2026-12-28
-- Descripción:
--   Agrega la columna opcional `descripcion` (text) a `public.categorias` para
--   mostrar un bloque introductorio SEO en la parte superior de las páginas de
--   categoría (`/categoria/$slug`) y subcategoría (`/categoria/$slug/$sub`),
--   alimentar `<meta name="description">`, `og:description` y Schema.org
--   `CollectionPage`, y permitir su gestión desde `/admin/categorias`.
--
-- Seguridad RLS:
--   - Las políticas existentes en `public.categorias` ya restringen INSERT/UPDATE/DELETE
--     exclusivamente a `public.is_admin()` y permiten SELECT público solo de lectura.
--   - La columna es NULL por defecto (100% retrocompatible con categorías existentes).
-- ============================================================================

ALTER TABLE public.categorias
  ADD COLUMN IF NOT EXISTS descripcion text;

COMMENT ON COLUMN public.categorias.descripcion IS
  'Descripción editorial/SEO opcional mostrada en la cabecera de la categoría o subcategoría y usada como base para meta description y Schema CollectionPage.';

-- Verificación rápida:
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'categorias' AND column_name = 'descripcion';

-- Rollback manual (solo si fuera necesario):
-- ALTER TABLE public.categorias DROP COLUMN IF EXISTS descripcion;
