-- ==============================================================================
-- Migración 026: Blindaje de Seguridad y Consistencia — Fase 4 (Cupones)
-- ==============================================================================
-- Corrige hallazgos críticos/altos/medios de auditoría multi-agente:
-- 1. C1: pedidos_integridad_y_precios() pasa a SECURITY DEFINER con REVOKE EXECUTE
--    para que anon pueda validar cupones, contar usos_por_cliente e incrementar
--    usos_actuales atómicamente bajo bloqueo FOR UPDATE.
-- 2. A2: categoria_ids coincide tanto con la categoría directa como con su parent_id
--    (subcategorías incluidas automáticamente).
-- 3. A3: Trigger pedidos_cupon_usos_sync() revierte usos_actuales al cancelar o
--    eliminar pedidos (y los re-incrementa si se reactiva un pedido cancelado).
-- 4. M2: validar_cupon() limita p_productos a 50, captura casts inválidos, valida
--    variante_id estrictamente y exige subtotal > 0.
-- 5. M4: Snapshot pedidos.productos usa whitelist estricta + imagen oficial de BD.
-- 6. M5: Si usos_por_cliente está definido, exige email no vacío en el trigger.
-- 7. B1: CHECK constraints de valor/fechas en cupones y regex de cupon_codigo.
-- 8. B3: Dry-run __RLS_TAMPER_DRY_RUN__ reporta cupon y descuento verificados.
-- 9. Admin testing: precios/ofertas/variantes/cupones también se validan al probar
--    /checkout con sesión admin; estado/izi_transaction_id se fuerzan solo a no-admin.

-- 1. CHECK constraints adicionales en public.cupones
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cupones_valor_porcentaje_check' AND conrelid = 'public.cupones'::regclass
  ) THEN
    ALTER TABLE public.cupones
      ADD CONSTRAINT cupones_valor_porcentaje_check
      CHECK (tipo <> 'porcentaje' OR (valor > 0 AND valor <= 100));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cupones_valor_monto_fijo_check' AND conrelid = 'public.cupones'::regclass
  ) THEN
    ALTER TABLE public.cupones
      ADD CONSTRAINT cupones_valor_monto_fijo_check
      CHECK (tipo <> 'monto_fijo' OR valor > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cupones_fechas_check' AND conrelid = 'public.cupones'::regclass
  ) THEN
    ALTER TABLE public.cupones
      ADD CONSTRAINT cupones_fechas_check
      CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio);
  END IF;
END $$;

-- 2. RPC pública validar_cupon() endurecida + soporte de subcategorías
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
  v_db_parent_cat_id uuid;
  v_db_variantes jsonb;
  v_variante_id text;
  v_variante_obj jsonb;
  v_variante_activo boolean;
  v_variante_precio numeric;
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
      RETURN jsonb_build_object('valido', false, 'mensaje', 'Este cupón no está disponible para este correo electrónico.');
    END IF;
  END IF;

  IF p_productos IS NULL OR jsonb_typeof(p_productos) <> 'array' OR jsonb_array_length(p_productos) = 0 THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Tu carrito está vacío.');
  END IF;

  IF jsonb_array_length(p_productos) > 50 THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'Tu carrito excede el límite de 50 productos distintos.');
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

    BEGIN
      v_qty := COALESCE((v_item->>'cantidad')::integer, 1);
    EXCEPTION WHEN OTHERS THEN
      CONTINUE;
    END;
    v_qty := GREATEST(1, LEAST(100, v_qty));

    SELECT p.precio, p.precio_oferta, p.categoria_id, c.parent_id, p.variantes
      INTO v_db_precio, v_db_precio_oferta, v_db_cat_id, v_db_parent_cat_id, v_db_variantes
      FROM public.productos p
      LEFT JOIN public.categorias c ON c.id = p.categoria_id
     WHERE p.id = v_prod_id AND p.activo = true;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_variante_id := NULLIF(btrim(COALESCE(v_item->>'variante_id', '')), '');
    IF v_variante_id IS NOT NULL THEN
      IF v_db_variantes IS NULL OR jsonb_typeof(v_db_variantes) <> 'array' THEN
        RETURN jsonb_build_object('valido', false, 'mensaje', 'Una variante de tu carrito ya no está disponible.');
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
        RETURN jsonb_build_object('valido', false, 'mensaje', 'Una variante de tu carrito ya no está disponible.');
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
    ELSIF v_db_precio_oferta IS NOT NULL AND v_db_precio_oferta > 0 AND v_db_precio_oferta < v_db_precio THEN
      v_precio_unitario := v_db_precio_oferta;
    ELSE
      v_precio_unitario := v_db_precio;
    END IF;

    IF v_precio_unitario IS NULL OR v_precio_unitario <= 0 THEN
      CONTINUE;
    END IF;

    v_subtotal := v_subtotal + (v_precio_unitario * v_qty);

    v_es_elegible := NOT v_tiene_restriccion
      OR (v_cupon.producto_ids IS NOT NULL AND v_prod_id = ANY(v_cupon.producto_ids))
      OR (
        v_cupon.categoria_ids IS NOT NULL
        AND (
          (v_db_cat_id IS NOT NULL AND v_db_cat_id = ANY(v_cupon.categoria_ids))
          OR (v_db_parent_cat_id IS NOT NULL AND v_db_parent_cat_id = ANY(v_cupon.categoria_ids))
        )
      );

    IF v_es_elegible THEN
      v_subtotal_elegible := v_subtotal_elegible + (v_precio_unitario * v_qty);
    END IF;
  END LOOP;

  IF v_subtotal <= 0 THEN
    RETURN jsonb_build_object('valido', false, 'mensaje', 'No hay productos válidos en tu carrito para aplicar este cupón.');
  END IF;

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
      WHEN v_delivery_gratis THEN 'Delivery gratis aplicado.'
      ELSE format('Ahorras S/ %s.', to_char(v_descuento, 'FM999990.00'))
    END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_cupon(text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validar_cupon(text, jsonb, text) TO anon, authenticated;

-- 3. Trigger anti-tampering SECURITY DEFINER con whitelist JSON, subcategorías y conteo real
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

    SELECT p.precio, p.precio_oferta, p.nombre, p.sku, p.categoria_id, c.parent_id, p.delivery_gratis, p.variantes, p.imagenes
      INTO v_db_precio, v_db_precio_oferta, v_db_nombre, v_db_sku, v_db_cat_id, v_db_parent_cat_id, v_db_delivery_gratis, v_db_variantes, v_db_imagenes
      FROM public.productos p
      LEFT JOIN public.categorias c ON c.id = p.categoria_id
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

    -- Metadata interna separada (nunca se persiste en NEW.productos)
    v_meta_elegible := v_meta_elegible || jsonb_build_array(
      jsonb_build_object(
        'id', v_prod_id,
        'cat_id', v_db_cat_id,
        'parent_cat_id', v_db_parent_cat_id,
        'sub', v_item_sub
      )
    );

    -- Whitelist estricta del snapshot persistido en pedidos.productos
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

  -- Validación estricta de cupón con bloqueo FOR UPDATE para evitar race conditions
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

REVOKE ALL ON FUNCTION public.pedidos_integridad_y_precios() FROM PUBLIC, anon, authenticated;

-- 4. Sincronización automática de usos_actuales al cancelar, reactivar o eliminar pedidos
CREATE OR REPLACE FUNCTION public.pedidos_cupon_usos_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado IS DISTINCT FROM 'cancelado'
       AND NEW.estado = 'cancelado'
       AND NULLIF(upper(btrim(COALESCE(OLD.cupon_codigo, ''))), '') IS NOT NULL THEN
      UPDATE public.cupones
         SET usos_actuales = GREATEST(0, usos_actuales - 1)
       WHERE codigo = upper(btrim(OLD.cupon_codigo));
    ELSIF OLD.estado = 'cancelado'
          AND NEW.estado IS DISTINCT FROM 'cancelado'
          AND NULLIF(upper(btrim(COALESCE(NEW.cupon_codigo, ''))), '') IS NOT NULL THEN
      UPDATE public.cupones
         SET usos_actuales = usos_actuales + 1
       WHERE codigo = upper(btrim(NEW.cupon_codigo));
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.estado IS DISTINCT FROM 'cancelado'
       AND NULLIF(upper(btrim(COALESCE(OLD.cupon_codigo, ''))), '') IS NOT NULL THEN
      UPDATE public.cupones
         SET usos_actuales = GREATEST(0, usos_actuales - 1)
       WHERE codigo = upper(btrim(OLD.cupon_codigo));
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.pedidos_cupon_usos_sync() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_pedidos_cupon_usos_sync' AND tgrelid = 'public.pedidos'::regclass
  ) THEN
    CREATE TRIGGER trg_pedidos_cupon_usos_sync
      AFTER UPDATE OF estado OR DELETE ON public.pedidos
      FOR EACH ROW
      EXECUTE FUNCTION public.pedidos_cupon_usos_sync();
  END IF;
END $$;
