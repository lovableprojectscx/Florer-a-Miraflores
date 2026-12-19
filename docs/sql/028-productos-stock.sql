-- =============================================================================
-- 028: Control de Stock por Producto + Descuento Atómico Idempotente
-- =============================================================================
-- - `productos.stock`:
--     NULL  = stock ilimitado / bajo pedido (default para arreglos florales)
--     >= 1  = stock limitado (peluches, chocolates, globos, regalos)
--     0     = agotado (sold out)
-- - `pedidos.stock_descontado_at`: marca idempotente para evitar descuentos
--   duplicados entre verify-izipay-payment, izipay-webhook y panel admin.
-- - Trigger `pedidos_integridad_y_precios()`: valida stock acumulado por
--   producto y protege `stock_descontado_at` contra manipulación anónima.
-- - RPC `descontar_stock_pedido(uuid)`: descuento atómico SECURITY DEFINER.
-- =============================================================================

ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS stock integer NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'productos_stock_no_negativo'
       AND conrelid = 'public.productos'::regclass
  ) THEN
    ALTER TABLE public.productos
      ADD CONSTRAINT productos_stock_no_negativo
      CHECK (stock IS NULL OR stock >= 0);
  END IF;
END $$;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS stock_descontado_at timestamptz NULL;

CREATE OR REPLACE FUNCTION public.pedidos_integridad_y_precios()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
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
  v_db_stock integer;
  v_db_cat_id uuid;
  v_db_parent_cat_id uuid;
  v_db_delivery_gratis boolean;
  v_db_variantes jsonb;
  v_db_imagenes text[];
  v_variante_id text;
  v_variante_obj jsonb;
  v_variante_activo boolean;
  v_variante_precio numeric;
  v_variante_nombre text;
  v_precio_unitario numeric;
  v_sku_final text;
  v_nombre_final text;
  v_imagen_final text;
  v_subtotal numeric := 0;
  v_delivery numeric := 0;
  v_descuento numeric := 0;
  v_tiene_delivery_gratis boolean := false;
  v_umbral_delivery_gratis numeric := NULL;
  v_productos_limpios jsonb := '[]'::jsonb;
  v_stock_por_prod jsonb := '{}'::jsonb;
  v_qty_acum integer := 0;
  v_cupon_code text;
  v_cupon public.cupones%ROWTYPE;
  v_hoy_lima date := (now() AT TIME ZONE 'America/Lima')::date;
  v_tiene_restriccion boolean := false;
  v_subtotal_elegible numeric := 0;
  v_usos_cliente integer := 0;
  v_item_sub numeric;
  v_meta_elegible jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    NEW.estado := 'pendiente';
    NEW.izi_transaction_id := NULL;
    NEW.meta_capi_sent_at := NULL;
    NEW.correo_enviado_at := NULL;
    NEW.stock_descontado_at := NULL;
  END IF;

  NEW.descuento := 0;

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

    SELECT p.precio, p.precio_oferta, p.nombre, p.sku, p.stock, p.categoria_id, c.parent_id, p.delivery_gratis, p.variantes, p.imagenes
      INTO v_db_precio, v_db_precio_oferta, v_db_nombre, v_db_sku, v_db_stock, v_db_cat_id, v_db_parent_cat_id, v_db_delivery_gratis, v_db_variantes, v_db_imagenes
      FROM public.productos p
      LEFT JOIN public.categorias c ON c.id = p.categoria_id
     WHERE p.id = v_prod_id
       AND p.activo = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El producto solicitado (%) no existe o no se encuentra disponible', v_prod_id
        USING ERRCODE = '22023';
    END IF;

    IF v_db_stock IS NOT NULL THEN
      IF v_db_stock <= 0 THEN
        RAISE EXCEPTION 'El producto "%" se encuentra agotado', v_db_nombre
          USING ERRCODE = '22023';
      END IF;
      v_qty_acum := COALESCE((v_stock_por_prod ->> (v_prod_id::text))::integer, 0) + v_qty;
      IF v_qty_acum > v_db_stock THEN
        RAISE EXCEPTION 'Stock insuficiente para "%" (disponible: %)', v_db_nombre, v_db_stock
          USING ERRCODE = '22023';
      END IF;
      v_stock_por_prod := jsonb_set(v_stock_por_prod, ARRAY[v_prod_id::text], to_jsonb(v_qty_acum));
    END IF;

    IF COALESCE(v_db_delivery_gratis, false) THEN
      v_tiene_delivery_gratis := true;
    END IF;

    v_variante_id := NULLIF(btrim(COALESCE(v_item->>'variante_id', '')), '');
    v_variante_nombre := NULL;
    v_sku_final := NULLIF(btrim(COALESCE(v_db_sku, '')), '');
    v_nombre_final := v_db_nombre;
    v_imagen_final := COALESCE(v_db_imagenes[1], '');

    IF v_variante_id IS NOT NULL THEN
      IF v_db_variantes IS NULL OR jsonb_typeof(v_db_variantes) <> 'array' THEN
        RAISE EXCEPTION 'La variante solicitada no existe para este producto'
          USING ERRCODE = '22023';
      END IF;

      v_variante_obj := NULL;
      FOR v_variante_obj IN SELECT value FROM jsonb_array_elements(v_db_variantes)
      LOOP
        IF jsonb_typeof(v_variante_obj) = 'object' AND v_variante_obj->>'id' = v_variante_id THEN
          BEGIN
            v_variante_activo := COALESCE((v_variante_obj->>'activo')::boolean, true);
          EXCEPTION WHEN OTHERS THEN
            v_variante_activo := false;
          END;
          IF v_variante_activo THEN
            EXIT;
          END IF;
        END IF;
        v_variante_obj := NULL;
      END LOOP;

      IF v_variante_obj IS NULL THEN
        RAISE EXCEPTION 'La variante seleccionada no está disponible'
          USING ERRCODE = '22023';
      END IF;

      BEGIN
        v_variante_precio := (v_variante_obj->>'precio')::numeric;
      EXCEPTION WHEN OTHERS THEN
        v_variante_precio := NULL;
      END;

      IF v_variante_precio IS NOT NULL AND v_variante_precio > 0 THEN
        v_precio_unitario := v_variante_precio;
      ELSE
        v_precio_unitario := v_db_precio;
      END IF;

      IF NULLIF(btrim(COALESCE(v_variante_obj->>'sku', '')), '') IS NOT NULL THEN
        v_sku_final := btrim(v_variante_obj->>'sku');
      END IF;

      IF NULLIF(btrim(COALESCE(v_variante_obj->>'nombre', '')), '') IS NOT NULL THEN
        v_variante_nombre := btrim(v_variante_obj->>'nombre');
        v_nombre_final := v_db_nombre || ' (' || v_variante_nombre || ')';
      END IF;
    ELSE
      IF v_db_precio_oferta IS NOT NULL AND v_db_precio_oferta > 0 AND v_db_precio_oferta < v_db_precio THEN
        v_precio_unitario := v_db_precio_oferta;
      ELSE
        v_precio_unitario := v_db_precio;
      END IF;
    END IF;

    v_item_sub := ROUND(v_precio_unitario, 2) * v_qty;
    v_subtotal := v_subtotal + v_item_sub;

    v_meta_elegible := v_meta_elegible || jsonb_build_array(
      jsonb_build_object(
        'id', v_prod_id,
        'cat_id', v_db_cat_id,
        'parent_cat_id', v_db_parent_cat_id,
        'sub', v_item_sub
      )
    );

    v_productos_limpios := v_productos_limpios || jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', v_prod_id,
          'nombre', v_nombre_final,
          'precio', ROUND(v_precio_unitario, 2),
          'cantidad', v_qty,
          'imagen', v_imagen_final,
          'sku', v_sku_final,
          'variante_id', v_variante_id,
          'variante_nombre', v_variante_nombre
        )
      )
    );
  END LOOP;

  v_cupon_code := NULLIF(upper(btrim(COALESCE(NEW.cupon_codigo, ''))), '');
  IF v_cupon_code IS NOT NULL THEN
    IF v_cupon_code !~ '^[A-Z0-9_-]{3,32}$' THEN
      RAISE EXCEPTION 'El código de cupón ingresado no es válido'
        USING ERRCODE = '22023';
    END IF;

    SELECT *
      INTO v_cupon
      FROM public.cupones
     WHERE codigo = v_cupon_code
     FOR UPDATE;

    IF NOT FOUND OR NOT v_cupon.activo THEN
      RAISE EXCEPTION 'El cupón % no existe o no está activo', v_cupon_code
        USING ERRCODE = '22023';
    END IF;
    IF v_cupon.fecha_inicio IS NOT NULL AND v_hoy_lima < v_cupon.fecha_inicio THEN
      RAISE EXCEPTION 'El cupón % aún no está vigente', v_cupon_code
        USING ERRCODE = '22023';
    END IF;
    IF v_cupon.fecha_fin IS NOT NULL AND v_hoy_lima > v_cupon.fecha_fin THEN
      RAISE EXCEPTION 'El cupón % ya venció', v_cupon_code
        USING ERRCODE = '22023';
    END IF;
    IF v_cupon.usos_maximos IS NOT NULL AND v_cupon.usos_actuales >= v_cupon.usos_maximos THEN
      RAISE EXCEPTION 'El cupón % alcanzó su límite de usos', v_cupon_code
        USING ERRCODE = '22023';
    END IF;
    IF v_cupon.usos_por_cliente IS NOT NULL THEN
      IF NULLIF(btrim(COALESCE(NEW.email, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Debes ingresar un correo electrónico válido para usar el cupón %', v_cupon_code
          USING ERRCODE = '22023';
      END IF;
      SELECT COUNT(*)
        INTO v_usos_cliente
        FROM public.pedidos
       WHERE upper(btrim(COALESCE(cupon_codigo, ''))) = v_cupon_code
         AND lower(btrim(COALESCE(email, ''))) = lower(btrim(NEW.email))
         AND estado <> 'cancelado';
      IF v_usos_cliente >= v_cupon.usos_por_cliente THEN
        RAISE EXCEPTION 'Ya alcanzaste el límite de usos para el cupón %', v_cupon_code
          USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_subtotal < v_cupon.monto_minimo THEN
      RAISE EXCEPTION 'Compra mínima no alcanzada para el cupón %', v_cupon_code
        USING ERRCODE = '22023';
    END IF;

    v_tiene_restriccion :=
      (v_cupon.categoria_ids IS NOT NULL AND array_length(v_cupon.categoria_ids, 1) > 0)
      OR (v_cupon.producto_ids IS NOT NULL AND array_length(v_cupon.producto_ids, 1) > 0);

    IF v_tiene_restriccion THEN
      SELECT COALESCE(SUM((elem->>'sub')::numeric), 0)
        INTO v_subtotal_elegible
        FROM jsonb_array_elements(v_meta_elegible) AS elem
       WHERE (v_cupon.producto_ids IS NOT NULL AND (elem->>'id')::uuid = ANY(v_cupon.producto_ids))
          OR (
            v_cupon.categoria_ids IS NOT NULL
            AND (
              (NULLIF(elem->>'cat_id', '') IS NOT NULL AND (elem->>'cat_id')::uuid = ANY(v_cupon.categoria_ids))
              OR (NULLIF(elem->>'parent_cat_id', '') IS NOT NULL AND (elem->>'parent_cat_id')::uuid = ANY(v_cupon.categoria_ids))
            )
          );

      IF v_subtotal_elegible <= 0 THEN
        RAISE EXCEPTION 'El cupón % no aplica a los productos seleccionados', v_cupon_code
          USING ERRCODE = '22023';
      END IF;
    ELSE
      v_subtotal_elegible := v_subtotal;
    END IF;

    IF v_cupon.tipo = 'porcentaje' THEN
      v_descuento := ROUND(v_subtotal_elegible * (LEAST(100, v_cupon.valor) / 100.0), 2);
      IF v_cupon.descuento_maximo IS NOT NULL AND v_descuento > v_cupon.descuento_maximo THEN
        v_descuento := ROUND(v_cupon.descuento_maximo, 2);
      END IF;
    ELSIF v_cupon.tipo = 'monto_fijo' THEN
      v_descuento := ROUND(LEAST(v_cupon.valor, v_subtotal_elegible), 2);
    ELSIF v_cupon.tipo = 'delivery_gratis' THEN
      v_tiene_delivery_gratis := true;
      v_descuento := 0;
    END IF;

    NEW.cupon_codigo := v_cupon_code;
    IF COALESCE(NEW.notas, '') <> '__RLS_TAMPER_DRY_RUN__' THEN
      UPDATE public.cupones
         SET usos_actuales = usos_actuales + 1
       WHERE id = v_cupon.id;
    END IF;
  ELSE
    NEW.cupon_codigo := NULL;
  END IF;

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
  NEW.descuento := ROUND(COALESCE(v_descuento, 0), 2);
  NEW.delivery := ROUND(COALESCE(v_delivery, 0), 2);
  NEW.total := ROUND(GREATEST(0, v_subtotal - COALESCE(v_descuento, 0)) + COALESCE(v_delivery, 0), 2);

  IF NEW.notas = '__RLS_TAMPER_DRY_RUN__' THEN
    RAISE EXCEPTION 'ANTI_TAMPER_VERIFIED:subtotal=%|delivery=%|total=%|estado=%|cupon=%|descuento=%',
      NEW.subtotal, NEW.delivery, NEW.total, NEW.estado, COALESCE(NEW.cupon_codigo, ''), NEW.descuento
      USING ERRCODE = 'P0099';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.descontar_stock_pedido(p_pedido_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_productos jsonb;
  v_item jsonb;
  v_prod_id uuid;
  v_qty integer;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'No autorizado para descontar stock'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.pedidos
     SET stock_descontado_at = now()
   WHERE id = p_pedido_id
     AND stock_descontado_at IS NULL
   RETURNING productos INTO v_productos;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_productos IS NULL OR jsonb_typeof(v_productos) <> 'array' THEN
    RETURN true;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_productos)
  LOOP
    IF jsonb_typeof(v_item) = 'object'
       AND COALESCE(v_item->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN
      v_prod_id := (v_item->>'id')::uuid;
      BEGIN
        v_qty := GREATEST(1, COALESCE((v_item->>'cantidad')::integer, 1));
      EXCEPTION WHEN OTHERS THEN
        v_qty := 1;
      END;

      UPDATE public.productos
         SET stock = GREATEST(0, stock - v_qty)
       WHERE id = v_prod_id
         AND stock IS NOT NULL;
    END IF;
  END LOOP;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.descontar_stock_pedido(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.descontar_stock_pedido(uuid) TO authenticated, service_role;
