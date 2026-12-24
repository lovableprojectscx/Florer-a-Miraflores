# SDD — Confirmación de Pago Autorizado, Medio de Pago y Vía de Llegada

**Fecha:** 24 de diciembre de 2026  
**Estado:** Implementado y verificado  
**Migración SQL:** `docs/sql/029-pedidos-pago-y-origen.sql`

---

## 1. Problema de Negocio

Durante la operación en producción de Florería Miraflores se detectó que:
1. El correo de pedido (`send-order-email`) se enviaba únicamente al crear el registro en `/checkout` (cuando `estado = 'pendiente'`), mostrando siempre *"Pendiente de confirmación"*. Al aprobarse el pago en Izipay (`PAID`), no se enviaba un correo confirmando que el cobro fue **Autorizado**.
2. `verify-izipay-payment` e `izipay-webhook` descartaban el detalle del medio de pago enviado por Izipay (`effectiveBrand` como Visa/Mastercard/Amex, `pan` enmascarado, `detailedStatus = AUTHORISED`, código de autorización del banco).
3. No se registraba ni mostraba de forma legible **por qué vía/canal llegó el cliente** (`Meta Ads · Instagram`, `Meta Ads · Facebook`, `Google Ads`, `Google orgánico`, `WhatsApp`, `Web directa`, campaña UTM).

---

## 2. Especificación Funcional (RF) y No Funcional (RNF)

- **RF-01 (Extracción Izipay):** Al validar `kr-answer` en `verify-izipay-payment` e `izipay-webhook`, extraer de la transacción `PAID`:
  - `pago_metodo`: etiqueta legible (ej. `Izipay · Visa •••• 4242` o `Izipay · Tarjeta`).
  - `pago_estado_detalle`: estado detallado de Izipay (`AUTHORISED`, `CAPTURED`, `PAID`).
  - `pago_autorizacion`: número de autorización bancaria (`authorizationNumber`) o UUID de transacción como respaldo.
  - `pago_autorizado_at`: timestamp UTC de confirmación del pago.
- **RF-02 (Correo automático de Pago Autorizado):** Cuando `verify-izipay-payment` o `izipay-webhook` confirma `PAID`, invocar en segundo plano (`EdgeRuntime.waitUntil`) a `send-order-email` con `mode: "pago_autorizado"` autenticado con `service_role`, idempotente mediante marca atómica `correo_pago_enviado_at`:
  - **Asunto Admin:** `✅ Pago autorizado FM-XXXXXX — S/ 150.00 (Izipay · Visa •••• 4242)`.
  - **Asunto Cliente:** `✅ Pago confirmado FM-XXXXXX — Florería Miraflores`.
  - **Contenido:** Bloque destacado con **Estado: AUTORIZADO / PAGADO**, **Medio de pago**, **Código de autorización / operación Izipay** y **Vía de llegada del cliente**.
- **RF-03 (Atribución First-Touch de Vía de Llegada):** Capturar al aterrizar en la tienda (`src/lib/attribution.ts`) `utm_source`, `utm_medium`, `utm_campaign`, `fbclid`, `gclid` y `document.referrer`, persistirlo en `localStorage`/`sessionStorage` y traducirlo a `canal_origen` legible al crear el pedido en `/checkout`.
- **RF-04 (Panel `/admin/pedidos` y CSV):** Mostrar bloque dedicado **«Pago y Origen»** en el detalle de cada pedido y exportar columnas `Medio de pago`, `Estado pago`, `Autorización Izipay`, `Vía de llegada` y `Campaña UTM` en el CSV.
- **RNF-01 (Seguridad RLS / Anti-Tampering):** Ningún visitante `anon` puede prellenar `pago_metodo`, `pago_estado_detalle`, `pago_autorizacion`, `pago_autorizado_at` ni `correo_pago_enviado_at` al insertar un pedido; el trigger `pedidos_integridad_y_precios()` los limpia forzosamente si `NOT public.is_admin()`.
- **RNF-02 (Cero latencia en cobro):** El envío del correo de pago autorizado corre con `EdgeRuntime.waitUntil()` y timeout de 5s para no retrasar la confirmación visual del cliente.
- **RNF-03 (Idempotencia):** `correo_pago_enviado_at` con `UPDATE ... WHERE correo_pago_enviado_at IS NULL` evita correos duplicados aunque `verify-izipay-payment` e `izipay-webhook` lleguen simultáneamente.

---

## 3. Esquema de Datos (`029-pedidos-pago-y-origen.sql`)

Columnas nuevas en `public.pedidos`:

| Columna | Tipo | Escrito por | Descripción |
|---|---|---|---|
| `pago_metodo` | `text` | `service_role` (Izipay) | Ej. `Izipay · Visa •••• 4242` |
| `pago_estado_detalle` | `text` | `service_role` (Izipay) | Ej. `AUTHORISED` / `PAID` |
| `pago_autorizacion` | `text` | `service_role` (Izipay) | Código de autorización bancaria / operación |
| `pago_autorizado_at` | `timestamptz` | `service_role` (Izipay) | Fecha y hora de autorización |
| `correo_pago_enviado_at` | `timestamptz` | `service_role` (`send-order-email`) | Marca atómica anti-duplicados |
| `canal_origen` | `text` | Checkout (`anon`) | Etiqueta legible (`Meta Ads · Instagram`, `Google`, `Web directa`, etc.) |
| `utm_source` | `text` | Checkout (`anon`) | Parámetro `utm_source` (máx. 100 chars) |
| `utm_medium` | `text` | Checkout (`anon`) | Parámetro `utm_medium` (máx. 100 chars) |
| `utm_campaign` | `text` | Checkout (`anon`) | Parámetro `utm_campaign` (máx. 120 chars) |

---

## 4. Matriz de Pruebas

1. **Unitarias (`tests/unit/attribution.test.ts` + `tests/unit/csv-export.test.ts`):**
   - Resolución de `canal_origen` para `fbclid`, `utm_source=ig/fb`, `gclid`, `google` orgánico, `whatsapp`, `tiktok`, `referrer` externo y acceso directo.
   - Persistencia first-touch sin sobrescribir la campaña original durante la navegación interna.
   - Exportación CSV con nuevas columnas de pago y origen alineadas.
2. **RLS en vivo (`npm run test:rls`):**
   - Verifica integridad del trigger `029` contra producción (19/19 tests).
3. **E2E (`npx playwright test`):**
   - Verifica captura de atribución UTM/fbclid en checkout y envío en payload de `pedidos`.
