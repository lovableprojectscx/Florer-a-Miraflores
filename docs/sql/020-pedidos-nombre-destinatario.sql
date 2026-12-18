-- Migración 020: Campo nombre_destinatario en pedidos (nombre y apellido de quien recibe el arreglo floral)
-- Nullable en PostgreSQL para mantener retrocompatibilidad con pedidos históricos y tests RLS dry-run.
-- Obligatorio en el formulario de checkout (Zod). No altera políticas RLS ni el trigger anti-tampering.

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS nombre_destinatario text;

COMMENT ON COLUMN public.pedidos.nombre_destinatario IS
  'Nombre y apellido completo de la persona que recibe el arreglo floral.';
