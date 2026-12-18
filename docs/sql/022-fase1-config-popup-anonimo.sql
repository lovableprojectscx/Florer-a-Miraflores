-- ==============================================================================
-- Migración 021: Fase 1 — Wa.link editable, Listón configurable, Email en Popup y Envío Anónimo
-- ==============================================================================
-- Puramente aditiva (ADD COLUMN IF NOT EXISTS).
-- Mantiene 100% de retrocompatibilidad con registros históricos, RLS y trigger anti-tampering.

-- 1. Config: mensaje de WhatsApp (Walink) editable + configuración completa del listón superior
ALTER TABLE public.config
  ADD COLUMN IF NOT EXISTS whatsapp_mensaje_contacto text,
  ADD COLUMN IF NOT EXISTS anuncio_barra_activo boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS anuncio_barra_mensajes jsonb,
  ADD COLUMN IF NOT EXISTS anuncio_barra_bg text,
  ADD COLUMN IF NOT EXISTS anuncio_barra_color text;

COMMENT ON COLUMN public.config.whatsapp_mensaje_contacto IS
  'Mensaje prellenado editable para los enlaces wa.me de contacto general (botón flotante, header, footer, catálogo).';
COMMENT ON COLUMN public.config.anuncio_barra_activo IS
  'Activa o desactiva la barra de anuncios superior (listón) sin perder los mensajes configurados.';
COMMENT ON COLUMN public.config.anuncio_barra_mensajes IS
  'Lista JSON de mensajes rotativos del listón superior: [{"texto": "...", "link": "..."}].';
COMMENT ON COLUMN public.config.anuncio_barra_bg IS
  'Color de fondo hexadecimal del listón superior (default #FAF8F5).';
COMMENT ON COLUMN public.config.anuncio_barra_color IS
  'Color de texto hexadecimal del listón superior (default #2C2420).';

-- 2. Suscriptores: correo electrónico en el popup de captación
ALTER TABLE public.suscriptores
  ADD COLUMN IF NOT EXISTS email text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'suscriptores_email_check'
  ) THEN
    ALTER TABLE public.suscriptores
      ADD CONSTRAINT suscriptores_email_check
      CHECK (email IS NULL OR (char_length(email) <= 120 AND email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'));
  END IF;
END $$;

COMMENT ON COLUMN public.suscriptores.email IS
  'Correo electrónico del suscriptor registrado desde el popup del Club Florería Miraflores.';

-- 3. Pedidos: opción de envío anónimo (ocultar remitente en tarjeta y entrega)
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS es_anonimo boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.pedidos.es_anonimo IS
  'Si es true, el comprador solicitó envío anónimo (no revelar su nombre en tarjeta ni al entregar).';
