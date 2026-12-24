# Informe Comparativo: Antes y Después — Confirmación de Pago Autorizado, Medio de Pago y Canal de Origen

**Proyecto:** Florería Miraflores (`https://floreriamiraflores.com`)  
**Fecha de despliegue:** 24 de diciembre de 2026  
**Commits:** `e39682b`, `2307600`  
**Migración SQL:** `docs/sql/029-pedidos-pago-y-origen.sql`  
**Edge Functions desplegadas:** `verify-izipay-payment` (v24), `izipay-webhook` (v24), `send-order-email` (v15)

---

## 1. Resumen Ejecutivo (Antes vs. Después)

| Área | ❌ ANTES | ✅ DESPUÉS |
|---|---|---|
| **Confirmación de pago por correo (Admin)** | Solo llegaba un correo al crear el pedido con estado **«Pendiente de confirmación»**. Cuando el cliente pagaba en Izipay, no llegaba ningún correo avisando que el pago fue aprobado. | Al aprobarse el cobro en Izipay, llega automáticamente un correo diferenciado con asunto **`✅ Pago autorizado FM-XXXXXX — S/ XX.XX (Izipay · Visa •••• 4242)`** y estado **AUTORIZADO / PAGADO**. |
| **Confirmación de pago por correo (Cliente)** | El cliente solo recibía el correo inicial de pedido registrado (sin confirmación posterior del cobro exitoso). | El cliente recibe **`✅ Pago confirmado FM-XXXXXX — Florería Miraflores`** indicando *"¡Tu pago fue confirmado!"*, el medio de pago usado y el código de operación. |
| **Medio de pago y autorización bancaria** | `verify-izipay-payment` e `izipay-webhook` solo cambiaban el estado a `pagado` y descartaban los datos devueltos por Izipay (marca de tarjeta, últimos 4 dígitos, estado `AUTHORISED` y código de autorización). | Se extraen y guardan automáticamente `pago_metodo` (ej. `Izipay · Visa •••• 4242`), `pago_estado_detalle` (`AUTHORISED` / `PAID`), `pago_autorizacion` (código bancario / operación) y `pago_autorizado_at`. |
| **Canal de origen / vía de llegada** | No se registraba desde dónde llegó el comprador ni qué campaña generó la venta. | Captura automática *first-touch* (`utm_source`, `utm_medium`, `utm_campaign`, `fbclid`, `gclid`, `document.referrer`) traducida a un canal legible (`Meta Ads · Instagram`, `Meta Ads · Facebook`, `Google Ads`, `Google orgánico`, `WhatsApp`, `Web directa`, etc.). |
| **Panel `/admin/pedidos`** | Solo mostraba estado genérico (`pendiente`, `pagado`, `cancelado`) sin datos del cobro ni del origen del cliente. Además, pedidos cancelados se mostraban como pendientes en ciertos textos. | Nuevo bloque **«Pago y Origen»** en el detalle del pedido con medio de pago, estado exacto (`Autorizado`, `Pendiente de confirmación`, `Cancelado`), código de autorización y vía de llegada/campaña. |
| **Exportación CSV de pedidos** | Sin columnas de medio de pago, autorización ni origen comercial. | Incluye columnas dedicadas: `Medio de pago`, `Estado pago`, `Autorización Izipay`, `Vía de llegada` y `Campaña UTM`. |
| **Protección contra correos duplicados** | Solo existía control para el correo inicial (`correo_enviado_at`). | Control atómico independiente `correo_pago_enviado_at` (`UPDATE ... WHERE correo_pago_enviado_at IS NULL`): aunque el navegador (`verify-izipay-payment`) y el webhook (`izipay-webhook`) lleguen al mismo tiempo, el correo de pago autorizado se envía **una sola vez**. |
| **Resiliencia SMTP y latencia en checkout** | Un fallo al enviar al cliente podía afectar el estado de envío del admin. | Envíos SMTP separados en bloques independientes (`admin` vs. `cliente`) y ejecutados en segundo plano vía `EdgeRuntime.waitUntil()` (timeout 15s) para mantener **0 ms de latencia adicional** al cliente al pagar. |
| **Seguridad RLS / Anti-Tampering** | Trigger `pedidos_integridad_y_precios()` validaba precios y estado `pendiente`. | Trigger reforzado: bloquea y limpia forzosamente `pago_metodo`, `pago_estado_detalle`, `pago_autorizacion`, `pago_autorizado_at` y `correo_pago_enviado_at` si un usuario anónimo intenta inyectarlos al crear un pedido. Solo `service_role` (Izipay) o un admin autenticado puede escribirlos. |

---

## 2. Flujo Operativo Comparado

### Antes
```text
Cliente llena /checkout
  └─► Crea pedido (estado: pendiente)
        └─► Envía correo: "Nuevo pedido — Pendiente de confirmación"
              └─► Cliente paga en Izipay (PAID)
                    └─► BD cambia a estado = 'pagado'
                          └─► ❌ No se envía correo de pago autorizado
                          └─► ❌ No se guarda tarjeta ni código de operación
                          └─► ❌ No se sabe por qué canal llegó el cliente
```

### Después
```text
Cliente llega desde anuncio / Google / redes / directo
  └─► Se captura canal_origen + UTMs (first-touch persistente)
        └─► Cliente llena /checkout y crea pedido (estado: pendiente + canal_origen)
              └─► Cliente paga en Izipay (PAID / AUTHORISED)
                    └─► verify-izipay-payment v24 / izipay-webhook v24:
                          ├─► Guarda pago_metodo, pago_estado_detalle, pago_autorizacion, pago_autorizado_at
                          ├─► Descuenta stock atómico y dispara Meta CAPI Purchase
                          └─► Envía correo automático (idempotente) via send-order-email v15:
                                ├─► Admin: "✅ Pago autorizado FM-XXXXXX" (tarjeta + operación + canal)
                                └─► Cliente: "✅ Pago confirmado FM-XXXXXX"
```

---

## 3. Verificación y Pruebas Ejecutadas

| Capa de prueba | Resultado | Evidencia |
|---|---|---|
| **Pruebas unitarias (`Vitest`)** | ✅ 47/47 archivos (**329/329 tests**) | Incluye `tests/unit/attribution.test.ts` y `tests/unit/csv-export.test.ts`. |
| **Pruebas E2E (`Playwright`)** | ✅ **14/14** en verde | `tests/e2e/atribucion-y-pago.spec.ts` (2/2) + `checkout`, `cupones` y `admin-pedidos` (12/12). |
| **Seguridad RLS y Anti-Tampering en vivo (`npm run test:rls`)** | ✅ **19/19** en verde | Ejecutado contra producción (`sdrkiomeesoctsxeidmu`) **después** de aplicar la migración `029`. |
| **Auditoría de código y seguridad (Subagente Auditor)** | ✅ Aprobada | Detectó y se corrigieron antes del deploy: cuerpo de email de cliente para `pago_autorizado`, `try/catch` SMTP separado admin/cliente, timeout de 15s en `waitUntil` y etiqueta `Cancelado` en UI/CSV. |
| **Prueba en vivo post-despliegue (Agente Browser QA)** | ✅ **0 errores** | Recorrido completo en `https://floreriamiraflores.com` con UTMs → ficha de producto → carrito → `/checkout` → `/admin/pedidos` con **0 errores de consola** y **0 HTTP 4xx/5xx**. |
