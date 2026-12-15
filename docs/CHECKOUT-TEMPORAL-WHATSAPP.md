# Checkout Temporal por WhatsApp (Sin Pasarela Online)

**Estado:** Activo temporalmente (`TEMPORAL_WHATSAPP_CHECKOUT = true` en `src/lib/whatsapp-pedido.ts`)  
**Fecha de aplicación:** 2026-12-14  
**Motivo:** La pasarela de pagos **IZIPay** está pendiente de habilitación / cambio de dominio por parte del comercio (actualmente vinculada a otro dominio).

---

## 1. Qué se cambió temporalmente

1. **Helper centralizado (`src/lib/whatsapp-pedido.ts`):**
   - Define `TEMPORAL_WHATSAPP_CHECKOUT = true`.
   - `buildWhatsappCarritoUrl(...)`: genera enlace `https://wa.me/...` con los productos del carrito, cantidades, subtotal y datos parciales de entrega si el cliente ya llenó campos del formulario.
   - `buildWhatsappPedidoUrl(...)`: genera enlace `https://wa.me/...` con el número de pedido (`FM-XXXXXX`), detalle completo de arreglos, subtotal, delivery, total en `PEN` y datos de entrega.

2. **Carrito lateral (`src/components/CartDrawer.tsx`):**
   - Mantiene el botón `Continuar al checkout →`.
   - Cuando `TEMPORAL_WHATSAPP_CHECKOUT` es `true`, muestra el botón verde **`Pedir carrito por WhatsApp`** que abre WhatsApp con el detalle del carrito y subtotal, más un aviso corto indicando que el pago online está en activación temporal.

3. **Checkout (`src/routes/checkout.tsx`):**
   - Muestra un aviso visible (`role="status"`) indicando que la pasarela de pago online con tarjeta (IZIPay) está en activación temporal y que puede registrar su pedido o enviarlo directo por WhatsApp (Yape, Plin o transferencia).
   - El botón principal de envío muestra **`Confirmar pedido — S/ ... PEN`** (en lugar de `Pagar con IZIPay`), registrando el pedido en Supabase con la validación de precios del servidor intacta.
   - Agrega el botón secundario **`Enviar carrito por WhatsApp`** debajo del formulario.
   - En el modal `¡Pedido registrado!`, actualiza el aviso a **Coordinación de pago por WhatsApp** y hace que **`Confirmar por WhatsApp`** envíe el pedido completo (`FM-XXXXXX`, productos, dirección, fecha/hora y total).

4. **Confirmación (`src/routes/confirmacion.tsx`):**
   - Muestra el recordatorio temporal de coordinación por WhatsApp y aprovecha el resumen guardado en `sessionStorage` (`fm_last_order_<numero>`) para incluir el detalle completo al pulsar **`Escribir por WhatsApp`** (con fallback seguro a `Hola, mi pedido es FM-XXXXXX`).

5. **Pruebas (`tests/unit/whatsapp-pedido.test.ts`, `tests/e2e/checkout.spec.ts`, `tests/e2e/orden-movil.spec.ts`):**
   - Pruebas unitarias para los mensajes y URLs de WhatsApp.
   - Selectores E2E compatibles tanto con el modo temporal (`Confirmar pedido`) como con la activación futura (`Pagar con IZIPay`).

---

## 2. Cómo revertir / activar IZIPay cuando lleguen las credenciales

1. En `src/lib/whatsapp-pedido.ts`, cambiar `export const TEMPORAL_WHATSAPP_CHECKOUT = false;` (esto oculta de inmediato el aviso temporal, el botón extra en `CartDrawer`, y restaura los textos base en `checkout.tsx` y `confirmacion.tsx`).
2. Implementar la Edge Function de IZIPay + Webhook en Supabase (`create-izipay-payment` / `izipay-webhook`) usando `SUPABASE_SERVICE_ROLE_KEY` para validar firma y actualizar `pedidos.estado = 'pagado'` + `pedidos.izi_transaction_id`.
3. Conectar el SDK de IZIPay en `src/routes/checkout.tsx` reemplazando la apertura directa del modal por el flujo de pago antes de confirmar.
4. Ejecutar `npm run verify` (lint, typecheck, unit tests, build) y `npm run test:e2e`.
