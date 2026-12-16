# Integración Pasarela de Pagos Izipay — Florería Miraflores

**Estado:** Código, Edge Functions, tests y arquitectura de failover implementados. Listo para despliegue en **Sandbox (Modo Prueba)** y posterior activación en **Producción**.

---

## 1. Arquitectura General

La pasarela utiliza el **Formulario Incrustado de Izipay (Krypton V4 / `micuentaweb.pe`)** para mantener cumplimiento PCI-DSS sin que los datos de tarjeta toquen nuestros servidores.

### Componentes
1. **`src/lib/izipay.ts`**:
   - Kill Switch (`isIzipayEnabled()`): solo habilita Izipay si `VITE_IZIPAY_ENABLED === "true"` y `VITE_IZIPAY_PUBLIC_KEY` está configurada.
   - Helpers de céntimos exactos (`solesToCents`), validación de formato `FM-XXXXXX`, verificación `HMAC-SHA256` timing-safe y mapeo de errores a español.
2. **Edge Functions en Supabase (`supabase/functions/`):**
   - `create-izipay-payment` (`verify_jwt: false`): recibe `{ numeroPedido }`, lee el `total` real y `email` desde `public.pedidos` (usando `SUPABASE_SERVICE_ROLE_KEY`, jamás confía en montos del navegador), llama a `POST https://api.micuentaweb.pe/api-payment/V4/Charge/CreatePayment` y retorna `{ formToken, mode }`.
   - `verify-izipay-payment` (`verify_jwt: false`): recibe `{ rawClientAnswer, hash }` desde el callback `KR.onSubmit` del navegador, valida firma `HMAC-SHA256` usando **`IZIPAY_HMAC_KEY`**, valida `orderStatus === 'PAID'`, moneda `PEN` y monto exacto, y marca `pedidos.estado = 'pagado'` + `izi_transaction_id` de forma idempotente.
   - `izipay-webhook` (`verify_jwt: false`): recibe el IPN server-to-server de Izipay (`application/x-www-form-urlencoded`), valida `kr-hash` usando **`IZIPAY_PASSWORD`** (regla oficial del Back Office Vendedor de Izipay), actualiza `pedidos.estado = 'pagado'` + `izi_transaction_id` de forma idempotente y responde `HTTP 200 OK`.
3. **Frontend (`src/components/IzipayPaymentModal.tsx`, `src/routes/checkout.tsx`, `src/routes/confirmacion.tsx`):**
   - Carga diferida de `kr-payment-form.min.js` y `kr-theme-classic.css` únicamente al abrir el modal de pago (cero impacto en LCP/PageSpeed del Home).
   - Confirmación diferenciada (`¡Pago confirmado!` + insignia `Pago verificado con Izipay`) en `/confirmacion?pagado=1`.

---

## 2. Regla Crítica de Firmas HMAC-SHA256 en Izipay

| Canal | Clave secreta que firma `kr-hash` | Edge Function |
| :--- | :--- | :--- |
| **IPN / Webhook** (servidor a servidor) | **`IZIPAY_PASSWORD`** (`testpassword_...` o `prodpassword_...`) | `izipay-webhook` |
| **Retorno navegador** (`KR.onSubmit`) | **`IZIPAY_HMAC_KEY`** (`Clave HMAC-SHA-256` de test o prod) | `verify-izipay-payment` |

---

## 3. Variables y Secrets

### Supabase Edge Functions Secrets (proyecto `sdrkiomeesoctsxeidmu`)
- `IZIPAY_USERNAME`: Usuario de tienda (ej. `60779060`)
- `IZIPAY_PASSWORD`: Contraseña API REST (`testpassword_...` en Sandbox / `prodpassword_...` en Producción)
- `IZIPAY_HMAC_KEY`: Clave HMAC-SHA-256 (`test` en Sandbox / `producción` en Producción)
- `IZIPAY_API_URL`: `https://api.micuentaweb.pe`

### Vercel / Frontend (`.env`)
- `VITE_IZIPAY_ENABLED`: `"false"` (WhatsApp / Kill Switch) o `"true"` (Izipay activo)
- `VITE_IZIPAY_PUBLIC_KEY`: Clave pública JavaScript (`60779060:testpublickey_...` en Sandbox / `60779060:publickey_...` en Producción)

---

## 4. Configuración del IPN en el Back Office Vendedor de Izipay

1. Entrar a **Configuración → Reglas de notificaciones**.
2. Editar **"URL de notificación al final del pago"**.
3. Configurar la URL (tanto para modo **TEST** como **PRODUCCIÓN**):
   ```text
   https://sdrkiomeesoctsxeidmu.supabase.co/functions/v1/izipay-webhook
   ```
4. Guardar cambios y verificar que el estado cambie de `No parametrizada` a activa.

---

## 5. Runbook de Contingencia (Arquitectura en Caso de Fallas)

| Incidente | Qué hace el sistema automáticamente | Acción operativa |
| :--- | :--- | :--- |
| **Izipay no responde o tarda > 10s** | El pedido `FM-XXXXXX` ya está guardado en `pedidos` (`pendiente`). El modal muestra botones **"Reintentar pago con tarjeta"** y **"Finalizar por WhatsApp (Yape / Plin)"**. | Ninguna para incidencias puntuales; el cliente finaliza por WhatsApp sin perder su carrito. |
| **Caída prolongada de Izipay** | — | En Vercel → Environment Variables, cambiar `VITE_IZIPAY_ENABLED=false` y redeploy (< 1 min). El checkout revierte al modo WhatsApp inmediatamente. |
| **Cliente cerró pestaña tras pagar** | El IPN `izipay-webhook` marca el pedido como `pagado` en Supabase segundos después. | Verificar en `/admin/pedidos` el `estado = pagado` y el código `izi_transaction_id`. |
| **Tarjeta rechazada** | Muestra error claro en español, conserva el carrito y permite reintentar sin duplicar el pedido. | Cliente puede probar otra tarjeta o usar WhatsApp. |
| **Sospecha de filtración de claves** | — | En Back Office Izipay → *Claves de API REST*, pulsar **"Generar una nueva contraseña de producción"** y **"Generar una nueva clave HMAC-SHA-256 de producción"**, luego actualizar los secrets en Supabase. |

---

## 6. Pruebas QA Obligatorias

- **Unitarias (Vitest):** `npm run test` → `tests/unit/izipay.test.ts` (céntimos, formato `FM-XXXXXX`, HMAC-SHA256 válido/inválido, tampering de monto/moneda/orden, mapeo de errores).
- **E2E (Playwright):** `npx playwright test tests/e2e/izipay-checkout.spec.ts` + regresión de `checkout.spec.ts` y `orden-movil.spec.ts`.
- **Tarjetas oficiales Sandbox Izipay:**
  - Aprobada: `4970100000000014` (fecha futura, CVV `123`)
  - Rechazada: `4970100000000022` (fecha futura, CVV `123`)
