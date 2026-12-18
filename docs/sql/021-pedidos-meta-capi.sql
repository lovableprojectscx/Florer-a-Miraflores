-- Migración 021: Columnas de atribución e idempotencia para Meta Conversions API (CAPI)
-- Todas las columnas son nullable para mantener retrocompatibilidad con pedidos históricos,
-- tests RLS dry-run y el trigger anti-tampering (trg_pedidos_zz_integridad_precios).

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS fbp text,
  ADD COLUMN IF NOT EXISTS fbc text,
  ADD COLUMN IF NOT EXISTS client_user_agent text,
  ADD COLUMN IF NOT EXISTS meta_capi_sent_at timestamptz;

COMMENT ON COLUMN public.pedidos.fbp IS
  'Cookie _fbp de Meta Pixel capturada en el checkout para mejorar Event Match Quality en CAPI.';
COMMENT ON COLUMN public.pedidos.fbc IS
  'Cookie _fbc (o derivada de fbclid) capturada en el checkout para atribución de anuncios en CAPI.';
COMMENT ON COLUMN public.pedidos.client_user_agent IS
  'User-Agent del navegador del comprador para envío server-side en Meta Conversions API.';
COMMENT ON COLUMN public.pedidos.meta_capi_sent_at IS
  'Marca atómica de idempotencia: fecha/hora en que se envió el evento Purchase a Meta CAPI.';
