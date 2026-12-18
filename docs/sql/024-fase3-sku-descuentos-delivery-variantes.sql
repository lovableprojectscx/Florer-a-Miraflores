-- ==============================================================================
-- Migración 024: Fase 3 — SKU, Precio Oferta, Delivery Gratis y Variantes
-- ==============================================================================
-- Puramente aditiva en tablas + actualización del trigger anti-tampering
-- `pedidos_integridad_y_precios()` para validar variantes, ofertas y delivery gratis
-- en el servidor (imposible de manipular desde el navegador).

-- 1. Productos: SKU, precio_oferta, delivery_gratis, variantes (jsonb)
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS precio_oferta numeric CHECK (precio_oferta IS NULL OR precio_oferta > 0),
  ADD COLUMN IF NOT EXISTS delivery_gratis boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS variantes jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_sku_unico
  ON public.productos (upper(btrim(sku)))
  WHERE sku IS NOT NULL AND btrim(sku) <> '';

COMMENT ON COLUMN public.productos.sku IS
  'Código SKU interno único por producto (case-insensitive).';
COMMENT ON COLUMN public.productos.precio_oferta IS
  'Precio promocional vigente en soles; solo aplica cuando es menor a precio.';
COMMENT ON COLUMN public.productos.delivery_gratis IS
  'Si es true, el envío del pedido es gratuito (S/ 0.00).';
COMMENT ON COLUMN public.productos.variantes IS
  'Lista JSON de variantes editables: [{"id":"...","nombre":"...","precio":180,"sku":"...","activo":true}].';

-- 2. Config: umbral global opcional de delivery gratis por monto mínimo
ALTER TABLE public.config
  ADD COLUMN IF NOT EXISTS delivery_gratis_desde numeric
  CHECK (delivery_gratis_desde IS NULL OR delivery_gratis_desde > 0);

COMMENT ON COLUMN public.config.delivery_gratis_desde IS
  'Monto mínimo de subtotal en soles para otorgar delivery gratis automáticamente (NULL = desactivado).';

-- 3. Trigger anti-tampering actualizado: valida precio oferta, variantes activas y delivery gratis en servidor
CREATE OR REPLACE FUNCTION public.pedidos_integridad_y_precios()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_prod_id uuid;
  v_qty integer;
  v_db_precio numeric;
  v_db_precio_oferta numeric;
  v_db_nombre text;
  v_db_sku text;
  v_db_delivery_gratis boolean;
  v_db_variantes jsonb;
  v_variante_id text;
  v_variante_obj jsonb;
  v_precio_unitario numeric;
  v_sku_final text;
  v_nombre_final text;
  v_subtotal numeric := 0;
  v_delivery numeric := 0;
  v_tiene_delivery_gratis boolean := false;
  v_umbral_delivery_gratis numeric := NULL;
  v_productos_limpios jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    NEW.estado := 'pendiente';
    NEW.izi_transaction_id := NULL;

    IF NEW.productos IS NULL OR jsonb_typeof(NEW.productos) <> 'array' OR jsonb_array_length(NEW.productos) = 0 THEN
      RAISE EXCEPTION 'El pedido debe contener al menos un producto válido'
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(NEW.productos) > 50 THEN
      RAISE EXCEPTION 'Un pedido no puede exceder los 50 productos distintos'
        USING ERRCODE = '22023';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(NEW.productos)
    LOOP
      IF jsonb_typeof(v_item) <> 'object' OR COALESCE(v_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'ID de producto inválido en el pedido'
          USING ERRCODE = '22023';
      END IF;

      v_prod_id := (v_item->>'id')::uuid;

      BEGIN
        v_qty := COALESCE((v_item->>'cantidad')::integer, 1);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Cantidad de producto inválida'
          USING ERRCODE = '22023';
      END;

      IF v_qty < 1 OR v_qty > 100 THEN
        RAISE EXCEPTION 'Cantidad de producto fuera de rango permitido (1-100)'
          USING ERRCODE = '22023';
      END IF;

      SELECT p.precio, p.precio_oferta, p.nombre, p.sku, p.delivery_gratis, p.variantes
        INTO v_db_precio, v_db_precio_oferta, v_db_nombre, v_db_sku, v_db_delivery_gratis, v_db_variantes
        FROM public.productos p
       WHERE p.id = v_prod_id
         AND p.activo = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'El producto solicitado (%) no existe o no se encuentra disponible', v_prod_id
          USING ERRCODE = '22023';
      END IF;

      IF COALESCE(v_db_delivery_gratis, false) THEN
        v_tiene_delivery_gratis := true;
      END IF;

      v_variante_id := NULLIF(btrim(COALESCE(v_item->>'variante_id', '')), '');
      v_sku_final := NULLIF(btrim(COALESCE(v_db_sku, '')), '');
      v_nombre_final := v_db_nombre;

      IF v_variante_id IS NOT NULL THEN
        IF v_db_variantes IS NULL OR jsonb_typeof(v_db_variantes) <> 'array' THEN
          RAISE EXCEPTION 'La variante solicitada no existe para este producto'
            USING ERRCODE = '22023';
        END IF;

        SELECT elem
          INTO v_variante_obj
          FROM jsonb_array_elements(v_db_variantes) AS elem
         WHERE elem->>'id' = v_variante_id
           AND COALESCE((elem->>'activo')::boolean, true) = true
         LIMIT 1;

        IF v_variante_obj IS NULL THEN
          RAISE EXCEPTION 'La variante seleccionada no está disponible'
            USING ERRCODE = '22023';
        END IF;

        v_precio_unitario := COALESCE((v_variante_obj->>'precio')::numeric, v_db_precio);
        IF v_precio_unitario <= 0 THEN
          v_precio_unitario := v_db_precio;
        END IF;

        IF NULLIF(btrim(COALESCE(v_variante_obj->>'sku', '')), '') IS NOT NULL THEN
          v_sku_final := btrim(v_variante_obj->>'sku');
        END IF;

        IF NULLIF(btrim(COALESCE(v_variante_obj->>'nombre', '')), '') IS NOT NULL THEN
          v_nombre_final := v_db_nombre || ' (' || btrim(v_variante_obj->>'nombre') || ')';
        END IF;
      ELSE
        IF v_db_precio_oferta IS NOT NULL AND v_db_precio_oferta > 0 AND v_db_precio_oferta < v_db_precio THEN
          v_precio_unitario := v_db_precio_oferta;
        ELSE
          v_precio_unitario := v_db_precio;
        END IF;
      END IF;

      v_subtotal := v_subtotal + (v_precio_unitario * v_qty);

      v_productos_limpios := v_productos_limpios || jsonb_build_array(
        v_item || jsonb_build_object(
          'precio', ROUND(v_precio_unitario, 2),
          'nombre', v_nombre_final,
          'cantidad', v_qty,
          'sku', v_sku_final
        )
      );
    END LOOP;

    IF NEW.distrito_id IS NULL THEN
      RAISE EXCEPTION 'Debe seleccionar un distrito de entrega válido'
        USING ERRCODE = '22023';
    END IF;

    SELECT d.precio_delivery
      INTO v_delivery
      FROM public.distritos d
     WHERE d.id = NEW.distrito_id
       AND d.activo = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El distrito de entrega seleccionado no es válido o no tiene cobertura activa'
        USING ERRCODE = '22023';
    END IF;

    SELECT c.delivery_gratis_desde
      INTO v_umbral_delivery_gratis
      FROM public.config c
     LIMIT 1;

    IF v_tiene_delivery_gratis OR (v_umbral_delivery_gratis IS NOT NULL AND v_subtotal >= v_umbral_delivery_gratis) THEN
      v_delivery := 0;
    END IF;

    NEW.productos := v_productos_limpios;
    NEW.subtotal := ROUND(v_subtotal, 2);
    NEW.delivery := ROUND(COALESCE(v_delivery, 0), 2);
    NEW.total := ROUND(v_subtotal + COALESCE(v_delivery, 0), 2);

    IF NEW.notas = '__RLS_TAMPER_DRY_RUN__' THEN
      RAISE EXCEPTION 'ANTI_TAMPER_VERIFIED:subtotal=%|delivery=%|total=%|estado=%',
        NEW.subtotal, NEW.delivery, NEW.total, NEW.estado
        USING ERRCODE = 'P0099';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
