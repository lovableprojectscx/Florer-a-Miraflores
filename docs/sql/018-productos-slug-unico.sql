-- =============================================================================
-- 018: Slugs únicos SEO para public.productos (/producto/miel-rosa)
-- =============================================================================
-- 1. Agrega columna `slug` a `public.productos`.
-- 2. Backfill determinístico para los productos existentes:
--    - Activos más antiguos conservan el slug limpio sin número.
--    - Nombres duplicados reciben sufijo incremental (-2, -3, ...).
-- 3. Crea índice único `idx_productos_slug_unique` y trigger BEFORE INSERT/UPDATE
--    para autogenerar slug único si viene vacío (preservando estabilidad SEO).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.slugify_texto(p_texto text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $fn$
DECLARE
  v_clean text;
BEGIN
  v_clean := lower(trim(COALESCE(p_texto, '')));
  v_clean := translate(
    v_clean,
    'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
    'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc'
  );
  v_clean := regexp_replace(v_clean, '[^a-z0-9]+', '-', 'g');
  v_clean := trim(both '-' from v_clean);
  IF v_clean = '' THEN
    RETURN 'producto';
  END IF;
  RETURN v_clean;
END;
$fn$;

ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS slug text;

-- Backfill determinístico resolviendo colisiones (activos primero, luego más antiguos)
WITH base AS (
  SELECT
    id,
    public.slugify_texto(nombre) AS base_slug,
    row_number() OVER (
      PARTITION BY public.slugify_texto(nombre)
      ORDER BY activo DESC, created_at ASC, id ASC
    ) AS rn
  FROM public.productos
  WHERE slug IS NULL OR trim(slug) = ''
),
resolved AS (
  SELECT
    id,
    CASE WHEN rn = 1 THEN base_slug ELSE base_slug || '-' || rn::text END AS final_slug
  FROM base
)
UPDATE public.productos p
SET slug = r.final_slug
FROM resolved r
WHERE p.id = r.id;

-- Segunda pasada defensiva por si un slug con sufijo chocara con un nombre literal
DO $$
DECLARE
  rec record;
  v_candidate text;
  v_counter integer;
BEGIN
  FOR rec IN
    SELECT id, slug
    FROM (
      SELECT
        id,
        slug,
        row_number() OVER (PARTITION BY slug ORDER BY activo DESC, created_at ASC, id ASC) AS rn
      FROM public.productos
    ) t
    WHERE rn > 1
  LOOP
    v_counter := 2;
    LOOP
      v_candidate := rec.slug || '-' || v_counter::text;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.productos WHERE slug = v_candidate AND id <> rec.id);
      v_counter := v_counter + 1;
    END LOOP;
    UPDATE public.productos SET slug = v_candidate WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE public.productos
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_slug_unique
  ON public.productos (slug);

-- Trigger para asegurar slug único al crear productos (y normalizar si se edita manualmente)
CREATE OR REPLACE FUNCTION public.productos_ensure_unique_slug()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
DECLARE
  v_base text;
  v_candidate text;
  v_counter integer := 2;
BEGIN
  IF NEW.slug IS NULL OR trim(NEW.slug) = '' THEN
    v_base := public.slugify_texto(NEW.nombre);
  ELSE
    v_base := public.slugify_texto(NEW.slug);
  END IF;

  v_candidate := v_base;
  WHILE EXISTS (
    SELECT 1
    FROM public.productos
    WHERE slug = v_candidate
      AND id IS DISTINCT FROM NEW.id
  ) LOOP
    v_candidate := v_base || '-' || v_counter::text;
    v_counter := v_counter + 1;
  END LOOP;

  NEW.slug := v_candidate;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_productos_ensure_unique_slug ON public.productos;
CREATE TRIGGER trg_productos_ensure_unique_slug
  BEFORE INSERT OR UPDATE OF slug ON public.productos
  FOR EACH ROW
  EXECUTE FUNCTION public.productos_ensure_unique_slug();
