-- ==============================================================================
-- MIGRACIÓN 017: Columna mostrar_en_menu en tabla categorias
-- Florería Miraflores — Control independiente de la tira superior en PC
--
-- DESCRIPCIÓN:
-- Agrega la columna opcional `mostrar_en_menu` (boolean, default true) a la tabla
-- `categorias` para que el administrador pueda ocultar o mostrar botones en la barra
-- horizontal de escritorio (PC) sin desactivar la categoría ni romper sus URLs
-- (`/categoria/:slug`), colecciones de portada o catálogo móvil.
--
-- IDEMPOTENCIA:
-- Utiliza `ADD COLUMN IF NOT EXISTS`.
-- ==============================================================================

ALTER TABLE public.categorias
ADD COLUMN IF NOT EXISTS mostrar_en_menu boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.categorias.mostrar_en_menu IS 'Controla si la categoría aparece en la barra horizontal superior de escritorio (PC). Si es false, su URL y vista móvil siguen activas.';

-- ==============================================================================
-- VERIFICACIÓN (SELECT DESPUÉS):
-- SELECT column_name, data_type, column_default, is_nullable
-- FROM information_schema.columns
-- WHERE table_name = 'categorias' AND column_name = 'mostrar_en_menu';
-- ==============================================================================

-- ==============================================================================
-- REVERSA (ROLLBACK):
-- ALTER TABLE public.categorias DROP COLUMN IF EXISTS mostrar_en_menu;
-- ==============================================================================
