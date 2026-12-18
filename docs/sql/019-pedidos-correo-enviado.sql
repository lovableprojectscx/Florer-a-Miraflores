-- Migración 019: Columna de idempotencia para notificaciones por correo de pedidos (RF-080)
-- Evita reenvíos duplicados al cliente y a pedidos@floreriamiraflores.com.

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS correo_enviado_at timestamptz;

COMMENT ON COLUMN public.pedidos.correo_enviado_at IS
  'Fecha/hora en que la Edge Function send-order-email envió la notificación SMTP del pedido (idempotencia).';
