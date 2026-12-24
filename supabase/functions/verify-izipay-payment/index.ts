import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://floreriamiraflores.com",
  "https://www.floreriamiraflores.com",
  "https://florer-a-miraflores.vercel.app",
];

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowDevOrigins = Deno.env.get("ALLOW_DEV_ORIGINS") === "true";
  const isAllowed =
    ALLOWED_ORIGINS.includes(origin) ||
    (allowDevOrigins && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
    /^https:\/\/[a-z0-9-]+-florer-a-miraflores\.vercel\.app$/.test(origin);

  return {
    "Access-Control-Allow-Origin": isAllowed ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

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

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido." }, 405, cors);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const hmacKey = Deno.env.get("IZIPAY_HMAC_KEY");

    if (!supabaseUrl || !serviceRoleKey || !hmacKey) {
      console.error("[verify-izipay-payment] Faltan variables de entorno requeridas");
      return jsonResponse({ error: "Verificación de pago no configurada." }, 503, cors);
    }

    const body = (await req.json().catch(() => null)) as {
      rawClientAnswer?: string;
      hash?: string;
      hashAlgorithm?: string;
    } | null;

    const rawClientAnswer = body?.rawClientAnswer ?? "";
    const hash = body?.hash ?? "";
    const hashAlgorithm = (body?.hashAlgorithm ?? "sha256_hmac").toLowerCase();

    if (!rawClientAnswer || !hash || hashAlgorithm !== "sha256_hmac") {
      return jsonResponse({ error: "Payload de verificación incompleto." }, 400, cors);
    }

    const validSig = await verifyHmacSha256(rawClientAnswer, hash, hmacKey);
    if (!validSig) {
      console.warn("[verify-izipay-payment] Firma HMAC-SHA256 inválida");
      return jsonResponse({ error: "Firma de pago inválida." }, 403, cors);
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
      answer = JSON.parse(rawClientAnswer);
    } catch {
      return jsonResponse({ error: "Respuesta de pago con JSON inválido." }, 400, cors);
    }

    const orderId = answer.orderDetails?.orderId?.trim() ?? "";
    const orderStatus = answer.orderStatus ?? "";
    const amountCents = answer.orderDetails?.orderTotalAmount;
    const currency = answer.orderDetails?.orderCurrency;
    const paidTx = answer.transactions?.find((t) => t.status === "PAID") ?? answer.transactions?.at(-1);
    const transactionUuid = paidTx?.uuid ?? null;

    // Extraer detalle legible del medio de pago y autorización bancaria desde Izipay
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
      return jsonResponse({ error: "Número de pedido inválido en la respuesta." }, 400, cors);
    }
    if (currency !== "PEN") {
      return jsonResponse({ error: "Moneda inválida en la transacción." }, 400, cors);
    }

    if (orderStatus !== "PAID") {
      return jsonResponse(
        {
          ok: true,
          paid: false,
          orderId,
          transactionUuid,
          message: "El pago no fue aprobado.",
        },
        200,
        cors,
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: pedido, error: fetchErr } = await supabase
      .from("pedidos")
      .select(
        "id, numero, email, total, estado, izi_transaction_id, meta_capi_sent_at, correo_pago_enviado_at",
      )
      .eq("numero", orderId)
      .maybeSingle();

    if (fetchErr || !pedido) {
      return jsonResponse({ error: "Pedido no encontrado." }, 404, cors);
    }

    const expectedCents = Math.round((Number(pedido.total) + Number.EPSILON) * 100);
    if (typeof amountCents !== "number" || amountCents !== expectedCents) {
      console.error("[verify-izipay-payment] Discrepancia de monto:", {
        orderId,
        expectedCents,
        amountCents,
      });
      return jsonResponse({ error: "El monto pagado no coincide con el pedido." }, 403, cors);
    }

    const dispatchMetaCapi = (pedidoId: string) => {
      const clientIp =
        req.headers.get("cf-connecting-ip") ??
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        null;
      const clientUserAgent = req.headers.get("user-agent") ?? null;
      const task = fetch(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/meta-capi`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          pedidoId,
          clientIp,
          clientUserAgent,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch((err) => {
        console.warn("[verify-izipay-payment] Error invocando meta-capi (no bloqueante):", err);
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
        console.warn("[verify-izipay-payment] Error invocando send-order-email (pago):", err);
      });
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
        .EdgeRuntime;
      if (runtime?.waitUntil) {
        runtime.waitUntil(task);
      }
    };

    // Actualización idempotente (evita condiciones de carrera con el IPN)
    if (pedido.estado === "pagado") {
      const { error: stockErr } = await supabase.rpc("descontar_stock_pedido", {
        p_pedido_id: pedido.id,
      });
      if (stockErr) {
        console.error(
          "[verify-izipay-payment] Error descontando stock (already paid):",
          stockErr.message,
        );
      }
      if (!pedido.meta_capi_sent_at) {
        dispatchMetaCapi(pedido.id);
      }
      if (!pedido.correo_pago_enviado_at) {
        dispatchPaymentEmail(orderId, pedido.email);
      }
      return jsonResponse(
        {
          ok: true,
          paid: true,
          alreadyPaid: true,
          orderId,
          transactionUuid: pedido.izi_transaction_id ?? transactionUuid,
        },
        200,
        cors,
      );
    }
    if (pedido.estado === "cancelado") {
      console.warn("[verify-izipay-payment] Pago recibido para pedido cancelado:", {
        orderId,
        transactionUuid,
      });
      return jsonResponse(
        { error: "Este pedido fue cancelado. Contáctanos por WhatsApp para gestionar el reembolso." },
        409,
        cors,
      );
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
      console.error("[verify-izipay-payment] Error actualizando pedido:", updateErr.message);
      return jsonResponse({ error: "No se pudo registrar el estado pagado." }, 500, cors);
    }

    const alreadyPaid = !updatedRows || updatedRows.length === 0;

    // Descuento atómico e idempotente de stock para productos con inventario limitado
    const { error: stockErr } = await supabase.rpc("descontar_stock_pedido", {
      p_pedido_id: pedido.id,
    });
    if (stockErr) {
      console.error("[verify-izipay-payment] Error descontando stock:", stockErr.message);
    }

    // Disparo server-side a Meta Conversions API (CAPI) y correo de Pago Autorizado sin añadir latencia
    if (!alreadyPaid || !pedido.meta_capi_sent_at) {
      dispatchMetaCapi(pedido.id);
    }
    if (!alreadyPaid || !pedido.correo_pago_enviado_at) {
      dispatchPaymentEmail(orderId, pedido.email);
    }

    return jsonResponse(
      {
        ok: true,
        paid: true,
        alreadyPaid,
        orderId,
        transactionUuid,
      },
      200,
      cors,
    );
  } catch (err) {
    console.error("[verify-izipay-payment] Error inesperado:", err);
    return jsonResponse({ error: "Error interno al verificar el pago." }, 500, cors);
  }
});
