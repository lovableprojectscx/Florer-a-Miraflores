-- ==============================================================================
-- MIGRACIÓN 018: RPC segura para Libro de Reclamaciones (anon INSERT + RETURN)
-- Evita fallo RLS 42501 al usar .insert().select("numero, fecha") como anónimo
-- sin exponer SELECT sobre datos personales de otros consumidores.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.registrar_reclamacion(
  p_nombre text,
  p_documento text,
  p_domicilio text,
  p_email text,
  p_telefono text,
  p_tutor text,
  p_tipo text,
  p_monto numeric,
  p_descripcion text,
  p_motivo text,
  p_detalle text,
  p_pedido text
)
RETURNS TABLE(numero integer, fecha timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nombre text := left(btrim(coalesce(p_nombre, '')), 150);
  v_documento text := left(btrim(coalesce(p_documento, '')), 20);
  v_email text := left(btrim(coalesce(p_email, '')), 150);
  v_telefono text := left(btrim(coalesce(p_telefono, '')), 30);
  v_detalle text := left(btrim(coalesce(p_detalle, '')), 2000);
  v_pedido text := left(btrim(coalesce(p_pedido, '')), 2000);
  v_tipo text := CASE WHEN p_tipo IN ('Producto', 'Servicio') THEN p_tipo ELSE 'Producto' END;
  v_motivo text := CASE WHEN p_motivo ILIKE 'Queja%' THEN 'Queja' ELSE 'Reclamo' END;
  v_monto numeric := CASE WHEN p_monto IS NOT NULL AND p_monto >= 0 AND p_monto <= 100000 THEN p_monto ELSE NULL END;
BEGIN
  IF char_length(v_nombre) < 2 THEN
    RAISE EXCEPTION 'El nombre es obligatorio.';
  END IF;
  IF char_length(v_documento) < 6 THEN
    RAISE EXCEPTION 'El documento (DNI / CE) debe tener al menos 6 caracteres.';
  END IF;
  IF char_length(v_email) < 5 OR v_email NOT LIKE '%@%.%' THEN
    RAISE EXCEPTION 'Ingresa un correo electrónico válido.';
  END IF;
  IF char_length(v_telefono) < 6 THEN
    RAISE EXCEPTION 'El teléfono es obligatorio.';
  END IF;
  IF char_length(v_detalle) < 3 OR char_length(v_pedido) < 3 THEN
    RAISE EXCEPTION 'El detalle y el pedido del consumidor son obligatorios.';
  END IF;

  RETURN QUERY
  INSERT INTO public.reclamaciones (
    nombre,
    documento,
    domicilio,
    email,
    telefono,
    tutor,
    tipo,
    monto,
    descripcion,
    motivo,
    detalle,
    pedido
  )
  VALUES (
    v_nombre,
    v_documento,
    left(btrim(coalesce(p_domicilio, '')), 300),
    v_email,
    v_telefono,
    left(btrim(coalesce(p_tutor, '')), 150),
    v_tipo,
    v_monto,
    left(btrim(coalesce(p_descripcion, '')), 1500),
    v_motivo,
    v_detalle,
    v_pedido
  )
  RETURNING public.reclamaciones.numero, public.reclamaciones.fecha;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_reclamacion(
  text, text, text, text, text, text, text, numeric, text, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.registrar_reclamacion(
  text, text, text, text, text, text, text, numeric, text, text, text, text
) TO anon, authenticated;
