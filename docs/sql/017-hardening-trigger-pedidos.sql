-- =============================================================================
-- 017: Hardening del Trigger Anti-Tampering de Pedidos (límite de ítems <= 50)
-- =============================================================================
-- Complementa docs/sql/016-seguridad-rls-antitampering-indices.sql añadiendo
-- un tope explícito de 50 líneas de producto por pedido anónimo para mitigar
-- payloads masivos en POST /rest/v1/pedidos.
-- =============================================================================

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
  v_db_nombre text;
  v_subtotal numeric := 0;
  v_delivery numeric := 0;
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

      SELECT p.precio, p.nombre
        INTO v_db_precio, v_db_nombre
        FROM public.productos p
       WHERE p.id = v_prod_id
         AND p.activo = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'El producto solicitado (%) no existe o no se encuentra disponible', v_prod_id
          USING ERRCODE = '22023';
      END IF;

      v_subtotal := v_subtotal + (v_db_precio * v_qty);

      v_productos_limpios := v_productos_limpios || jsonb_build_array(
        v_item || jsonb_build_object(
          'precio', ROUND(v_db_precio, 2),
          'nombre', v_db_nombre,
          'cantidad', v_qty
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
