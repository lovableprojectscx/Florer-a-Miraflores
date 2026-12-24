import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyHmacSha256(payload: string, hash: string, secret: string): Promise<boolean> {
  if (!payload || !hash || !secret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqualHex(hex, hash);
}

/**
 * Webhook IPN oficial de Izipay (server-to-server).
 *
 * Nota clave del Back Office Vendedor de Izipay:
 * - El IPN firma `kr-answer` usando la **Contraseña de API REST** (`IZIPAY_PASSWORD`).
 * - Responde HTTP 200 OK cuando la firma es válida para evitar reintentos infinitos.
 */
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const izipayPassword = Deno.env.get("IZIPAY_PASSWORD");

    if (!supabaseUrl || !serviceRoleKey || !izipayPassword) {
      console.error("[izipay-webhook] Faltan variables de entorno requeridas");
      return new Response("Server configuration error", { status: 503 });
    }

    const contentType = req.headers.get("content-type") ?? "";
    let krAnswer = "";
    let krHash = "";
    let krHashAlgorithm = "sha256_hmac";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      const params = new URLSearchParams(text);
      krAnswer = params.get("kr-answer") ?? "";
      krHash = params.get("kr-hash") ?? "";
      krHashAlgorithm = (params.get("kr-hash-algorithm") ?? "sha256_hmac").toLowerCase();
    } else if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      krAnswer = String(form.get("kr-answer") ?? "");
      krHash = String(form.get("kr-hash") ?? "");
      krHashAlgorithm = String(form.get("kr-hash-algorithm") ?? "sha256_hmac").toLowerCase();
    } else {
      const json = (await req.json().catch(() => null)) as Record<string, string> | null;
      krAnswer = json?.["kr-answer"] ?? "";
      krHash = json?.["kr-hash"] ?? "";
      krHashAlgorithm = (json?.["kr-hash-algorithm"] ?? "sha256_hmac").toLowerCase();
    }

    if (!krAnswer || !krHash || krHashAlgorithm !== "sha256_hmac") {
      return new Response("Bad Request", { status: 400 });
    }

    // Izipay IPN firma con IZIPAY_PASSWORD (testpassword_... o prodpassword_...)
    const valid = await verifyHmacSha256(krAnswer, krHash, izipayPassword);
    if (!valid) {
      console.warn("[izipay-webhook] Firma IPN inválida rechazada");
      return new Response("Invalid signature", { status: 403 });
    }

    let answer: {
      orderStatus?: string;
      orderDetails?: {
        orderId?: string;
        orderTotalAmount?: number;
        orderCurrency?: string;
      };
      transactions?: Array<{
        uuid?: string;
        status?: string;
        detailedStatus?: string;
        paymentMethodType?: string;
        transactionDetails?: {
          cardDetails?: {
            effectiveBrand?: string;
            legacyTransId?: string;
            pan?: string;
            authorizationResponse?: {
              authorizationNumber?: string;
            };
          };
        };
      }>;
    };
    try {
      answer = JSON.parse(krAnswer);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    const orderId = answer.orderDetails?.orderId?.trim() ?? "";
    const orderStatus = answer.orderStatus ?? "";
    const amountCents = answer.orderDetails?.orderTotalAmount;
    const currency = answer.orderDetails?.orderCurrency;
    const paidTx = answer.transactions?.find((t) => t.status === "PAID") ?? answer.transactions?.at(-1);
    const transactionUuid = paidTx?.uuid ?? null;

    const cardDetails = paidTx?.transactionDetails?.cardDetails;
    const rawBrand = cardDetails?.effectiveBrand?.trim();
    const brandLabel = rawBrand
      ? rawBrand.charAt(0).toUpperCase() + rawBrand.slice(1).toLowerCase()
      : null;
    const rawPan = cardDetails?.pan?.trim() ?? "";
    const last4Match = rawPan.match(/(\d{4})$/);
    const last4 = last4Match ? `•••• ${last4Match[1]}` : null;
    const pagoMetodo = brandLabel
      ? `Izipay · ${brandLabel}${last4 ? ` ${last4}` : ""}`
      : paidTx?.paymentMethodType
        ? `Izipay · ${paidTx.paymentMethodType}`
        : "Izipay · Tarjeta";
    const pagoEstadoDetalle =
      paidTx?.detailedStatus?.trim() || orderStatus.trim() || "PAID";
    const pagoAutorizacion =
      cardDetails?.authorizationResponse?.authorizationNumber?.trim() ||
      cardDetails?.legacyTransId?.trim() ||
      transactionUuid;

    if (!/^FM-\d{6}$/.test(orderId)) {
      console.warn("[izipay-webhook] orderId fuera de formato FM-XXXXXX:", orderId);
      return new Response("OK - ignored", { status: 200 });
    }

    if (orderStatus !== "PAID") {
      console.info("[izipay-webhook] Evento no pagado recibido:", { orderId, orderStatus });
      return new Response("OK - non-paid status", { status: 200 });
    }

    if (currency !== "PEN") {
      console.error("[izipay-webhook] Moneda inesperada:", { orderId, currency });
      return new Response("Invalid currency", { status: 400 });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: pedido, error: fetchErr } = await supabase
      .from("pedidos")
      .select("id, numero, email, total, estado, meta_capi_sent_at, correo_pago_enviado_at")
      .eq("numero", orderId)
      .maybeSingle();

    if (fetchErr || !pedido) {
      console.error("[izipay-webhook] Pedido no encontrado:", orderId);
      return new Response("Order not found", { status: 404 });
    }

    const expectedCents = Math.round((Number(pedido.total) + Number.EPSILON) * 100);
    if (typeof amountCents !== "number" || amountCents !== expectedCents) {
      console.error("[izipay-webhook] Discrepancia de monto en IPN:", {
        orderId,
        expectedCents,
        amountCents,
      });
      return new Response("Amount mismatch", { status: 403 });
    }

    const dispatchMetaCapi = (pedidoId: string) => {
      const task = fetch(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/meta-capi`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({ pedidoId }),
        signal: AbortSignal.timeout(5000),
      }).catch((err) => {
        console.warn("[izipay-webhook] Error invocando meta-capi (no bloqueante):", err);
      });
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
        .EdgeRuntime;
      if (runtime?.waitUntil) {
        runtime.waitUntil(task);
      }
    };

    const dispatchPaymentEmail = (numero: string, pedidoEmail?: string | null) => {
      if (!pedidoEmail?.trim()) return;
      const task = fetch(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/send-order-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          numeroPedido: numero,
          email: pedidoEmail.trim(),
          mode: "pago_autorizado",
        }),
        signal: AbortSignal.timeout(15000),
      }).catch((err) => {
        console.warn("[izipay-webhook] Error invocando send-order-email (pago):", err);
      });
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
        .EdgeRuntime;
      if (runtime?.waitUntil) {
        runtime.waitUntil(task);
      }
    };

    if (pedido.estado === "pagado") {
      const { error: stockErr } = await supabase.rpc("descontar_stock_pedido", {
        p_pedido_id: pedido.id,
      });
      if (stockErr) {
        console.error("[izipay-webhook] Error descontando stock (already paid):", stockErr.message);
      }
      if (!pedido.meta_capi_sent_at) {
        dispatchMetaCapi(pedido.id);
      }
      if (!pedido.correo_pago_enviado_at) {
        dispatchPaymentEmail(orderId, pedido.email);
      }
      return new Response("OK - already paid", { status: 200 });
    }
    if (pedido.estado === "cancelado") {
      console.warn("[izipay-webhook] IPN PAID recibido para pedido cancelado (requiere revisión):", {
        orderId,
        transactionUuid,
      });
      return new Response("OK - order cancelled", { status: 200 });
    }

    const { data: updatedRows, error: updateErr } = await supabase
      .from("pedidos")
      .update({
        estado: "pagado",
        izi_transaction_id: transactionUuid,
        pago_metodo: pagoMetodo,
        pago_estado_detalle: pagoEstadoDetalle,
        pago_autorizacion: pagoAutorizacion,
        pago_autorizado_at: new Date().toISOString(),
      })
      .eq("id", pedido.id)
      .eq("estado", "pendiente")
      .select("id");

    if (updateErr) {
      console.error("[izipay-webhook] Error actualizando pedido:", updateErr.message);
      return new Response("Database update failed", { status: 500 });
    }

    // Descuento atómico e idempotente de stock para productos con inventario limitado
    const { error: stockErr } = await supabase.rpc("descontar_stock_pedido", {
      p_pedido_id: pedido.id,
    });
    if (stockErr) {
      console.error("[izipay-webhook] Error descontando stock:", stockErr.message);
    }

    if (!updatedRows || updatedRows.length === 0) {
      console.info("[izipay-webhook] Pedido ya transicionado concurrentemente:", {
        orderId,
        transactionUuid,
      });
      if (!pedido.meta_capi_sent_at) {
        dispatchMetaCapi(pedido.id);
      }
      if (!pedido.correo_pago_enviado_at) {
        dispatchPaymentEmail(orderId, pedido.email);
      }
    } else {
      // Disparo server-side a Meta Conversions API (CAPI) y correo de Pago Autorizado
      dispatchMetaCapi(pedido.id);
      dispatchPaymentEmail(orderId, pedido.email);
    }

    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("[izipay-webhook] Error inesperado:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
});
