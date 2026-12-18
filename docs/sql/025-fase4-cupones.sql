-- ==============================================================================
-- Migración 025: Fase 4 — Sistema de Cupones de Descuento (blindado en servidor)
-- ==============================================================================
-- 1. Tabla `public.cupones` con RLS estricta (anon NO puede listar todos los cupones).
-- 2. RPC pública `validar_cupon()` SECURITY DEFINER para validar un código puntual.
-- 3. Columnas `cupon_codigo` y `descuento` en `public.pedidos`.
-- 4. Actualización del trigger anti-tampering `pedidos_integridad_y_precios()`
--    para validar cupón, bloquear fila (FOR UPDATE), recalcular total e incrementar usos.

CREATE TABLE IF NOT EXISTS public.cupones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9_-]{3,32}$'),
  descripcion text,
  tipo text NOT NULL CHECK (tipo IN ('porcentaje', 'monto_fijo', 'delivery_gratis')),
  valor numeric NOT NULL DEFAULT 0 CHECK (valor >= 0),
  monto_minimo numeric NOT NULL DEFAULT 0 CHECK (monto_minimo >= 0),
  descuento_maximo numeric CHECK (descuento_maximo IS NULL OR descuento_maximo > 0),
  usos_maximos integer CHECK (usos_maximos IS NULL OR usos_maximos > 0),
  usos_por_cliente integer CHECK (usos_por_cliente IS NULL OR usos_por_cliente > 0),
  usos_actuales integer NOT NULL DEFAULT 0 CHECK (usos_actuales >= 0),
  fecha_inicio date,
  fecha_fin date,
  categoria_ids uuid[],
  producto_ids uuid[],
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cupones IS
  'Cupones promocionales con soporte para porcentaje, monto fijo, delivery gratis, vigencia, tope de usos y restricciones por categoría/producto.';

ALTER TABLE public.cupones ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'cupones' AND policyname = 'Admin all cupones'
  ) THEN
    CREATE POLICY "Admin all cupones" ON public.cupones
      FOR ALL TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS cupon_codigo text,
  ADD COLUMN IF NOT EXISTS descuento numeric NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.pedidos.cupon_codigo IS
  'Código de cupón validado e inmutable aplicado al pedido.';
COMMENT ON COLUMN public.pedidos.descuento IS
  'Monto descontado en soles calculado por el servidor (trigger anti-tampering).';

-- Función pública para validar UN cupón puntual (no expone el listado completo)
CREATE OR REPLACE FUNCTION public.validar_cupon(
  p_codigo text,
  p_productos jsonb,
  p_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_code text := upper(btrim(COALESCE(p_codigo, '')));
  v_cupon public.cupones%ROWTYPE;
  v_hoy_lima date := (now() AT TIME ZONE 'America/Lima')::date;
  v_item jsonb;
  v_prod_id uuid;
  v_qty integer;
  v_db_precio numeric;
  v_db_precio_oferta numeric;
  v_db_cat_id uuid;
  v_db_variantes jsonb;
  v_variante_id text;
  v_variante_obj jsonb;
  v_precio_unitario numeric;
  v_subtotal numeric := 0;
  v_subtotal_elegible numeric := 0;
  v_tiene_restriccion boolean := false;
  v_es_elegible boolean := false;
  v_usos_cliente integer := 0;
  v_descuento numeric := 0;
  v_delivery_gratis boolean := false;
BEGIN
  IF v_code = '' OR v_code !~ '^[A-Z0-9_-]{3,32}$' THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Ingresa un código de cupón válido.');
  END IF;

  SELECT *
    INTO v_cupon
    FROM public.cupones
   WHERE codigo = v_code
   LIMIT 1;

  IF NOT FOUND OR NOT v_cupon.activo THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'El cupón ingresado no existe o está inactivo.');
  END IF;

  IF v_cupon.fecha_inicio IS NOT NULL AND v_hoy_lima < v_cupon.fecha_inicio THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Este cupón aún no está vigente.');
  END IF;

  IF v_cupon.fecha_fin IS NOT NULL AND v_hoy_lima > v_cupon.fecha_fin THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Este cupón ya venció.');
  END IF;

  IF v_cupon.usos_maximos IS NOT NULL AND v_cupon.usos_actuales >= v_cupon.usos_maximos THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Este cupón ya alcanzó su límite de usos.');
  END IF;

  IF v_cupon.usos_por_cliente IS NOT NULL AND NULLIF(btrim(COALESCE(p_email, '')), '') IS NOT NULL THEN
    SELECT COUNT(*)
      INTO v_usos_cliente
      FROM public.pedidos
     WHERE upper(btrim(COALESCE(cupon_codigo, ''))) = v_code
       AND lower(btrim(COALESCE(email, ''))) = lower(btrim(p_email))
       AND estado <> 'cancelado';
    IF v_usos_cliente >= v_cupon.usos_por_cliente THEN
      RETURN jsonb_build_object('valido', false, 'mensaje', 'Ya alcanzaste el límite de usos de este cupón.');
    END IF;
  END IF;

  IF p_productos IS NULL OR jsonb_typeof(p_productos) <> 'array' OR jsonb_array_length(p_productos) = 0 THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Tu carrito está vacío.');
  END IF;

  v_tiene_restriccion :=
    (v_cupon.categoria_ids IS NOT NULL AND array_length(v_cupon.categoria_ids, 1) > 0)
    OR (v_cupon.producto_ids IS NOT NULL AND array_length(v_cupon.producto_ids, 1) > 0);

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_productos)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' OR COALESCE(v_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      CONTINUE;
    END IF;

    v_prod_id := (v_item->>'id')::uuid;
    v_qty := GREATEST(1, LEAST(100, COALESCE((v_item->>'cantidad')::integer, 1)));

    SELECT p.precio, p.precio_oferta, p.categoria_id, p.variantes
      INTO v_db_precio, v_db_precio_oferta, v_db_cat_id, v_db_variantes
      FROM public.productos p
     WHERE p.id = v_prod_id AND p.activo = true;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_variante_id := NULLIF(btrim(COALESCE(v_item->>'variante_id', '')), '');
    IF v_variante_id IS NOT NULL AND v_db_variantes IS NOT NULL AND jsonb_typeof(v_db_variantes) = 'array' THEN
      SELECT elem INTO v_variante_obj
        FROM jsonb_array_elements(v_db_variantes) AS elem
       WHERE elem->>'id' = v_variante_id AND COALESCE((elem->>'activo')::boolean, true) = true
       LIMIT 1;
      v_precio_unitario := COALESCE((v_variante_obj->>'precio')::numeric, v_db_precio);
    ELSIF v_db_precio_oferta IS NOT NULL AND v_db_precio_oferta > 0 AND v_db_precio_oferta < v_db_precio THEN
      v_precio_unitario := v_db_precio_oferta;
    ELSE
      v_precio_unitario := v_db_precio;
    END IF;

    v_subtotal := v_subtotal + (v_precio_unitario * v_qty);

    v_es_elegible := NOT v_tiene_restriccion
      OR (v_cupon.producto_ids IS NOT NULL AND v_prod_id = ANY(v_cupon.producto_ids))
      OR (v_cupon.categoria_ids IS NOT NULL AND v_db_cat_id IS NOT NULL AND v_db_cat_id = ANY(v_cupon.categoria_ids));

    IF v_es_elegible THEN
      v_subtotal_elegible := v_subtotal_elegible + (v_precio_unitario * v_qty);
    END IF;
  END LOOP;

  IF v_subtotal < v_cupon.monto_minimo THEN
    RETURN jsonb_build_object(
      'valido', false,
      'mensaje', format('Compra mínima de S/ %s para usar este cupón.', to_char(v_cupon.monto_minimo, 'FM999990.00'))
    );
  END IF;

  IF v_tiene_restriccion AND v_subtotal_elegible <= 0 THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Este cupón no aplica a los productos de tu carrito.');
  END IF;

  IF v_cupon.tipo = 'porcentaje' THEN
    v_descuento := ROUND(v_subtotal_elegible * (LEAST(100, v_cupon.valor) / 100.0), 2);
    IF v_cupon.descuento_maximo IS NOT NULL AND v_descuento > v_cupon.descuento_maximo THEN
      v_descuento := ROUND(v_cupon.descuento_maximo, 2);
    END IF;
  ELSIF v_cupon.tipo = 'monto_fijo' THEN
    v_descuento := ROUND(LEAST(v_cupon.valor, v_subtotal_elegible), 2);
  ELSIF v_cupon.tipo = 'delivery_gratis' THEN
    v_delivery_gratis := true;
    v_descuento := 0;
  END IF;

  RETURN jsonb_build_object(
    'valido', true,
    'codigo', v_cupon.codigo,
    'tipo', v_cupon.tipo,
    'valor', v_cupon.valor,
    'descuento', v_descuento,
    'delivery_gratis', v_delivery_gratis,
    'mensaje', CASE
      WHEN v_delivery_gratis THEN '¡Cupón aplicado! Delivery gratis.'
      ELSE format('¡Cupón %s aplicado! Ahorras S/ %s.', v_cupon.codigo, to_char(v_descuento, 'FM999990.00'))
    END
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.validar_cupon(text, jsonb, text) TO anon, authenticated;

-- Trigger anti-tampering actualizado con validación de cupón, bloqueo FOR UPDATE e incremento atómico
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
  v_db_cat_id uuid;
  v_db_delivery_gratis boolean;
  v_db_variantes jsonb;
  v_variante_id text;
  v_variante_obj jsonb;
  v_precio_unitario numeric;
  v_sku_final text;
  v_nombre_final text;
  v_subtotal numeric := 0;
  v_delivery numeric := 0;
  v_descuento numeric := 0;
  v_tiene_delivery_gratis boolean := false;
  v_umbral_delivery_gratis numeric := NULL;
  v_productos_limpios jsonb := '[]'::jsonb;
  v_cupon_code text;
  v_cupon public.cupones%ROWTYPE;
  v_hoy_lima date := (now() AT TIME ZONE 'America/Lima')::date;
  v_tiene_restriccion boolean := false;
  v_subtotal_elegible numeric := 0;
  v_usos_cliente integer := 0;
  v_item_cat_map jsonb := '{}'::jsonb;
  v_item_sub numeric;
BEGIN
  IF NOT public.is_admin() THEN
    NEW.estado := 'pendiente';
    NEW.izi_transaction_id := NULL;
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

      SELECT p.precio, p.precio_oferta, p.nombre, p.sku, p.categoria_id, p.delivery_gratis, p.variantes
        INTO v_db_precio, v_db_precio_oferta, v_db_nombre, v_db_sku, v_db_cat_id, v_db_delivery_gratis, v_db_variantes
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

      v_item_sub := v_precio_unitario * v_qty;
      v_subtotal := v_subtotal + v_item_sub;

      v_item_cat_map := v_item_cat_map || jsonb_build_object(
        v_prod_id::text,
        COALESCE((v_item_cat_map->>v_prod_id::text)::numeric, 0) + v_item_sub
      );

      v_productos_limpios := v_productos_limpios || jsonb_build_array(
        v_item || jsonb_build_object(
          'precio', ROUND(v_precio_unitario, 2),
          'nombre', v_nombre_final,
          'cantidad', v_qty,
          'sku', v_sku_final,
          '_cat_id', v_db_cat_id
        )
      );
    END LOOP;

    -- Validación estricta de cupón con bloqueo FOR UPDATE para evitar race conditions
    v_cupon_code := NULLIF(upper(btrim(COALESCE(NEW.cupon_codigo, ''))), '');
    IF v_cupon_code IS NOT NULL THEN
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
      IF v_cupon.usos_por_cliente IS NOT NULL AND NULLIF(btrim(COALESCE(NEW.email, '')), '') IS NOT NULL THEN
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
        SELECT COALESCE(SUM((elem->>'precio')::numeric * (elem->>'cantidad')::integer), 0)
          INTO v_subtotal_elegible
          FROM jsonb_array_elements(v_productos_limpios) AS elem
         WHERE (v_cupon.producto_ids IS NOT NULL AND (elem->>'id')::uuid = ANY(v_cupon.producto_ids))
            OR (v_cupon.categoria_ids IS NOT NULL AND NULLIF(elem->>'_cat_id', '') IS NOT NULL AND (elem->>'_cat_id')::uuid = ANY(v_cupon.categoria_ids));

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

    -- Quitar clave interna `_cat_id` antes de persistir el snapshot en pedidos.productos
    SELECT COALESCE(jsonb_agg(elem - '_cat_id'), '[]'::jsonb)
      INTO v_productos_limpios
      FROM jsonb_array_elements(v_productos_limpios) AS elem;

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
      RAISE EXCEPTION 'ANTI_TAMPER_VERIFIED:subtotal=%|delivery=%|total=%|estado=%',
        NEW.subtotal, NEW.delivery, NEW.total, NEW.estado
        USING ERRCODE = 'P0099';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
