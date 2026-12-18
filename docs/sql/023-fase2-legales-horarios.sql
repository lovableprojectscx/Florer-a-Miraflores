-- ==============================================================================
-- Migración 023: Fase 2 — Páginas Legales Editables y Motor Configurable de Horarios
-- ==============================================================================
-- Puramente aditiva (CREATE TABLE IF NOT EXISTS, INSERT ... ON CONFLICT DO NOTHING,
-- ADD COLUMN IF NOT EXISTS). Mantiene 100% de retrocompatibilidad y seguridad RLS.

-- 1. Tabla de páginas legales editables desde /admin/legales
CREATE TABLE IF NOT EXISTS public.paginas_legales (
  slug text PRIMARY KEY CHECK (slug IN ('terminos', 'privacidad', 'cambios-y-devoluciones')),
  titulo text NOT NULL,
  contenido_markdown text NOT NULL,
  ultima_actualizacion text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.paginas_legales IS
  'Contenido editable en Markdown para Términos y condiciones, Política de privacidad y Política de cambios y devoluciones.';

ALTER TABLE public.paginas_legales ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'paginas_legales' AND policyname = 'Public read paginas_legales'
  ) THEN
    CREATE POLICY "Public read paginas_legales" ON public.paginas_legales
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'paginas_legales' AND policyname = 'Admin all paginas_legales'
  ) THEN
    CREATE POLICY "Admin all paginas_legales" ON public.paginas_legales
      FOR ALL TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;

-- Seed inicial con los textos legales vigentes (idempotente)
INSERT INTO public.paginas_legales (slug, titulo, ultima_actualizacion, contenido_markdown)
VALUES
  (
    'terminos',
    'Términos y condiciones',
    '15 de octubre de 2026',
    E'## 1. Quiénes somos\n\nFlorería Miraflores es una tienda virtual operada por **Grupo Flowerstore SAC**, RUC **20613383159**, con atención exclusivamente en línea en Lima, Perú. No contamos con tienda física.\n\nContacto: pedidos@floreriamiraflores.com · WhatsApp +51 939 777 654 · Atención de 9:00 a. m. a 9:00 p. m., todos los días.\n\n## 2. Aceptación\n\nAl realizar un pedido en floreriamiraflores.com aceptas estos Términos y condiciones y nuestra Política de cambios y devoluciones. Te pedimos marcarlo expresamente antes de confirmar tu compra.\n\n## 3. Productos\n\nNuestros arreglos se elaboran con flores naturales y frescas. Por su naturaleza, cada arreglo puede presentar pequeñas variaciones de color, tamaño, forma o apertura respecto de las fotografías, que son referenciales.\n\nSi alguna flor o insumo no está disponible por temporada, podremos reemplazarlo por otro de igual o mayor valor y de estilo similar, manteniendo el diseño general del arreglo.\n\n## 4. Precios\n\nLos precios se muestran en soles (S/) e incluyen IGV. El costo de delivery se muestra por separado antes de confirmar el pedido. Los precios y promociones pueden cambiar sin previo aviso, pero se respeta el precio vigente al momento de tu compra.\n\n## 5. Pedidos y pagos\n\nAceptamos Visa, Mastercard, American Express, Yape y Plin. El pedido se considera confirmado cuando el pago ha sido verificado. Si no podemos atender tu pedido, te contactaremos para coordinar una alternativa o devolverte el importe pagado.\n\n## 6. Entregas\n\n- Hacemos delivery en Lima y Callao, en los distritos indicados en la web.\n- Entrega el mismo día para pedidos confirmados antes de las 5:00 p. m., sujeto a disponibilidad.\n- Es responsabilidad del cliente ingresar correctamente la dirección, la referencia y los datos de quien recibe.\n- Si la dirección es incorrecta o nadie recibe el pedido, se reprogramará la entrega y el cliente deberá pagar un nuevo delivery. En estos casos no corresponde reembolso.\n\n## 7. Cancelaciones\n\nPuedes cancelar tu pedido hasta 24 horas antes de la fecha de entrega, escribiéndonos por WhatsApp o al correo de contacto. Pasado ese plazo, el arreglo ya está en preparación y no es posible cancelarlo.\n\n## 8. Cambios, reclamos y devoluciones\n\nSe rigen por nuestra [Política de cambios y devoluciones](/cambios-y-devoluciones). Además, ponemos a tu disposición nuestro [Libro de Reclamaciones](/libro-de-reclamaciones) virtual, conforme a la normativa vigente.\n\n## 9. Datos personales\n\nEl tratamiento de tus datos se rige por nuestra [Política de privacidad](/privacidad).\n\n## 10. Ley aplicable\n\nEstos términos se rigen por las leyes de la República del Perú, incluido el Código de Protección y Defensa del Consumidor (Ley N.° 29571).'
  ),
  (
    'privacidad',
    'Política de privacidad',
    '15 de octubre de 2026',
    E'## 1. Responsable\n\nEl responsable del tratamiento de tus datos personales es **Grupo Flowerstore SAC**, RUC **20613383159**, que opera la tienda virtual Florería Miraflores (Lima, Perú).\n\nContacto para temas de datos personales: pedidos@floreriamiraflores.com\n\nEsta política cumple con la Ley N.° 29733, Ley de Protección de Datos Personales, y su Reglamento.\n\n## 2. Qué datos recopilamos\n\n- **Al comprar:** nombre, teléfono, correo, dirección y referencia de entrega, nombre de quien recibe y el mensaje de la tarjeta.\n- **Al suscribirte al Club:** nombre, correo electrónico y número de WhatsApp.\n- **Al usar el Libro de Reclamaciones:** los datos que indica el formulario.\n\nNo recopilamos ni almacenamos los datos completos de tu tarjeta: los pagos con tarjeta los procesa la pasarela de pago.\n\n## 3. Para qué los usamos\n\n- **Gestionar tu pedido:** confirmarlo, prepararlo, entregarlo y comunicarnos contigo o con quien recibe. Sin estos datos no podemos atender tu compra.\n- **Atender reclamos y cumplir obligaciones legales y tributarias.**\n- **Enviarte promociones y novedades por WhatsApp y correo electrónico:** solo si lo aceptas expresamente marcando la casilla del Club. Es opcional y puedes darte de baja cuando quieras.\n\n## 4. Con quién los compartimos\n\nNo vendemos tus datos. Solo los compartimos con proveedores que nos ayudan a operar la tienda: servicios de alojamiento web y base de datos, la pasarela de pago y el personal de reparto.\n\n## 5. Cuánto tiempo los guardamos\n\n- Datos de pedidos: el tiempo necesario para atenderlos y el que exijan las normas tributarias y de protección al consumidor.\n- Datos del Club: hasta que te des de baja.\n\n## 6. Tus derechos\n\nPuedes ejercer tus derechos de acceso, rectificación, cancelación y oposición (ARCO) escribiendo a pedidos@floreriamiraflores.com.'
  ),
  (
    'cambios-y-devoluciones',
    'Política de cambios y devoluciones',
    '15 de octubre de 2026',
    E'Nuestros productos son flores naturales y perecibles. Por eso aplicamos estas condiciones, que aceptas al realizar tu compra.\n\n## 1. Producto dañado o diferente\n\nSi tu arreglo llega dañado o es distinto al que compraste, debes avisarnos **dentro de las 2 horas siguientes a la entrega**, por WhatsApp (+51 939 777 654), enviando **foto o video del arreglo tal como llegó**. Pasado ese plazo o sin esa evidencia, no podremos atender el reclamo como producto dañado.\n\n## 2. Variaciones naturales\n\nLas flores son naturales: pueden presentar pequeñas variaciones de color, tamaño, forma o apertura respecto de las fotos, que son referenciales. Si una flor no está disponible por temporada, la reemplazamos por otra de igual o mayor valor. Estas variaciones no se consideran un producto diferente.\n\n## 3. Cómo lo solucionamos\n\nSi tu reclamo procede, **primero reponemos o reenviamos el arreglo**. El reembolso solo procede si no es posible reponerlo.\n\n## 4. Sin devoluciones por arrepentimiento\n\nPor tratarse de productos perecibles elaborados a pedido, no aceptamos devoluciones por cambio de opinión.\n\n## 5. Dirección incorrecta o nadie recibe\n\nSi la dirección está mal o nadie recibe el pedido, reprogramamos la entrega y el cliente paga un nuevo delivery. En estos casos no corresponde reembolso.\n\n## 6. Cancelaciones\n\nPuedes cancelar hasta 24 horas antes de la fecha de entrega. Después, el arreglo ya está en preparación y no puede cancelarse.\n\n## 7. Libro de Reclamaciones\n\nEsta política no limita tu derecho a presentar un reclamo o queja en nuestro [Libro de Reclamaciones](/libro-de-reclamaciones) virtual, que responderemos dentro del plazo legal.'
  )
ON CONFLICT (slug) DO NOTHING;

-- 2. Config: reglas configurables de horarios y fechas bloqueadas de entrega
ALTER TABLE public.config
  ADD COLUMN IF NOT EXISTS horarios_config jsonb;

COMMENT ON COLUMN public.config.horarios_config IS
  'Reglas editables de horarios de entrega: corte_mismo_dia_hora, franjas (value, label, hora_corte, activo), fechas_bloqueadas (YYYY-MM-DD[]) y dias_bloqueados (0-6[]).';
