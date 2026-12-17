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
    const izipayUser = Deno.env.get("IZIPAY_USERNAME");
    const izipayPassword = Deno.env.get("IZIPAY_PASSWORD");
    const izipayApiUrl = (Deno.env.get("IZIPAY_API_URL") ?? "https://api.micuentaweb.pe").replace(
      /\/+$/,
      "",
    );

    if (!supabaseUrl || !serviceRoleKey || !izipayUser || !izipayPassword) {
      console.error("[create-izipay-payment] Faltan variables de entorno requeridas");
      return jsonResponse({ error: "Pasarela de pagos no configurada en el servidor." }, 503, cors);
    }

    const body = (await req.json().catch(() => null)) as {
      numeroPedido?: string;
      email?: string;
    } | null;
    const numeroPedido = body?.numeroPedido?.trim() ?? "";
    const email = body?.email?.trim().toLowerCase() ?? "";

    if (!/^FM-\d{6}$/.test(numeroPedido)) {
      return jsonResponse({ error: "Número de pedido inválido." }, 400, cors);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "Correo electrónico requerido para iniciar el pago." }, 400, cors);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: pedido, error: dbError } = await supabase
      .from("pedidos")
      .select("id, numero, email, total, estado")
      .eq("numero", numeroPedido)
      .maybeSingle();

    if (dbError) {
      console.error("[create-izipay-payment] Error DB:", dbError.message);
      return jsonResponse({ error: "No se pudo consultar el pedido." }, 500, cors);
    }
    const pedidoEmail = (pedido?.email ?? "").trim().toLowerCase();
    if (!pedido || pedidoEmail !== email) {
      return jsonResponse({ error: "Pedido no encontrado." }, 404, cors);
    }
    if (pedido.estado === "pagado") {
      return jsonResponse({ error: "Este pedido ya fue pagado." }, 409, cors);
    }
    if (pedido.estado === "cancelado") {
      return jsonResponse({ error: "Este pedido fue cancelado." }, 400, cors);
    }
    if (pedido.estado !== "pendiente") {
      return jsonResponse(
        { error: "Este pedido ya está en proceso y no admite nuevos cobros." },
        409,
        cors,
      );
    }

    const totalNum = Number(pedido.total);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      return jsonResponse({ error: "El monto del pedido es inválido." }, 400, cors);
    }

    const amountCents = Math.round((totalNum + Number.EPSILON) * 100);
    const basicAuth = btoa(`${izipayUser}:${izipayPassword}`);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    let iziRes: Response;
    try {
      iziRes = await fetch(`${izipayApiUrl}/api-payment/V4/Charge/CreatePayment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${basicAuth}`,
        },
        body: JSON.stringify({
          amount: amountCents,
          currency: "PEN",
          orderId: pedido.numero,
          customer: {
            email: pedido.email || "pedidos@floreriamiraflores.com",
          },
        }),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      console.error("[create-izipay-payment] Error/timeout llamando a Izipay:", fetchErr);
      return jsonResponse(
        {
          error:
            "La pasarela Izipay tardó demasiado en responder. Puedes reintentar o finalizar por WhatsApp.",
        },
        504,
        cors,
      );
    } finally {
      clearTimeout(timer);
    }

    const iziData = (await iziRes.json().catch(() => null)) as {
      status?: string;
      mode?: "TEST" | "PRODUCTION";
      answer?: {
        formToken?: string;
        errorCode?: string;
        errorMessage?: string;
      };
    } | null;

    if (!iziRes.ok || iziData?.status !== "SUCCESS" || !iziData?.answer?.formToken) {
      console.error("[create-izipay-payment] Izipay rechazó CreatePayment:", {
        httpStatus: iziRes.status,
        status: iziData?.status,
        errorCode: iziData?.answer?.errorCode,
      });
      return jsonResponse(
        {
          error:
            "No pudimos iniciar el formulario de pago en este momento. Puedes reintentar o finalizar por WhatsApp.",
        },
        502,
        cors,
      );
    }

    return jsonResponse(
      {
        formToken: iziData.answer.formToken,
        mode: iziData.mode ?? "TEST",
        orderId: pedido.numero,
        amountCents,
        currency: "PEN",
      },
      200,
      cors,
    );
  } catch (err) {
    console.error("[create-izipay-payment] Error inesperado:", err);
    return jsonResponse({ error: "Error interno al iniciar el pago." }, 500, cors);
  }
});
