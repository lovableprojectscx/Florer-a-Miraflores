import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const META_GRAPH_VERSION = "v21.0";
const DEFAULT_PIXEL_ID = "1571387174798452";

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function normalizePhonePE(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "";
  return digits.length === 9 && digits.startsWith("9") ? `51${digits}` : digits;
}

interface PedidoCapiRow {
  id: string;
  numero: string;
  nombre_cliente: string | null;
  email: string | null;
  telefono: string | null;
  total: number | null;
  estado: string | null;
  productos: Array<{ id: string; precio: number; cantidad: number }> | null;
  fbp: string | null;
  fbc: string | null;
  client_user_agent: string | null;
  meta_capi_sent_at: string | null;
}

/**
 * Edge Function `meta-capi`:
 * Permite reenviar o certificar manualmente (solo con Authorization: Bearer <SERVICE_ROLE_KEY>)
 * el evento `Purchase` de un pedido ya pagado en `public.pedidos`.
 */
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const accessToken = Deno.env.get("META_CAPI_ACCESS_TOKEN")?.trim() ?? "";
    const pixelId = Deno.env.get("META_PIXEL_ID")?.trim() || DEFAULT_PIXEL_ID;
    const defaultTestCode = Deno.env.get("META_CAPI_TEST_EVENT_CODE")?.trim() || "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Supabase no configurado." }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Solo llamadas internas autenticadas con service_role (comparación en tiempo constante)
    const authHeader = req.headers.get("authorization") ?? "";
    if (!timingSafeEqualStr(authHeader, `Bearer ${serviceRoleKey}`)) {
      return new Response(JSON.stringify({ error: "No autorizado." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!accessToken) {
      return new Response(JSON.stringify({ ok: false, skipped: true, reason: "META_CAPI_ACCESS_TOKEN no configurado" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = (await req.json().catch(() => null)) as {
      pedidoId?: string;
      numeroPedido?: string;
      clientIp?: string | null;
      clientUserAgent?: string | null;
      testEventCode?: string | null;
    } | null;

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let query = supabase
      .from("pedidos")
      .select(
        "id, numero, nombre_cliente, email, telefono, total, estado, productos, fbp, fbc, client_user_agent, meta_capi_sent_at",
      );

    if (body?.pedidoId) {
      query = query.eq("id", body.pedidoId);
    } else if (body?.numeroPedido && /^FM-\d{6}$/.test(body.numeroPedido.trim())) {
      query = query.eq("numero", body.numeroPedido.trim());
    } else {
      return new Response(JSON.stringify({ error: "pedidoId o numeroPedido requerido." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: pedido, error: fetchErr } = await query.maybeSingle<PedidoCapiRow>();
    if (fetchErr || !pedido) {
      return new Response(JSON.stringify({ error: "Pedido no encontrado." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (pedido.estado !== "pagado") {
      return new Response(JSON.stringify({ ok: true, skipped: true, reason: "Pedido no pagado" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (pedido.meta_capi_sent_at) {
      return new Response(JSON.stringify({ ok: true, skipped: true, reason: "Ya enviado" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Marca atómica de idempotencia antes de llamar a Graph API
    const { data: claimed, error: claimErr } = await supabase
      .from("pedidos")
      .update({ meta_capi_sent_at: new Date().toISOString() })
      .eq("id", pedido.id)
      .is("meta_capi_sent_at", null)
      .select("id")
      .maybeSingle();

    if (claimErr || !claimed) {
      return new Response(JSON.stringify({ ok: true, skipped: true, reason: "Reclamado concurrentemente" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const emailNorm = (pedido.email ?? "").trim().toLowerCase();
    const phoneNorm = normalizePhonePE(pedido.telefono);
    const nameParts = (pedido.nombre_cliente ?? "").trim().split(/\s+/).filter(Boolean);
    const fnNorm = normalizeText(nameParts[0]);
    const lnNorm = normalizeText(nameParts.slice(1).join(" "));

    const [emHash, phHash, fnHash, lnHash, ctHash, countryHash] = await Promise.all([
      emailNorm ? sha256Hex(emailNorm) : Promise.resolve(""),
      phoneNorm ? sha256Hex(phoneNorm) : Promise.resolve(""),
      fnNorm ? sha256Hex(fnNorm) : Promise.resolve(""),
      lnNorm ? sha256Hex(lnNorm) : Promise.resolve(""),
      sha256Hex("lima"),
      sha256Hex("pe"),
    ]);

    const userData: Record<string, unknown> = {
      ct: [ctHash],
      country: [countryHash],
    };
    if (emHash) userData.em = [emHash];
    if (phHash) userData.ph = [phHash];
    if (fnHash) userData.fn = [fnHash];
    if (lnHash) userData.ln = [lnHash];
    if (pedido.fbp?.trim()) userData.fbp = pedido.fbp.trim();
    if (pedido.fbc?.trim()) userData.fbc = pedido.fbc.trim();
    const ua = pedido.client_user_agent?.trim() || body?.clientUserAgent?.trim();
    if (ua) userData.client_user_agent = ua;
    if (body?.clientIp?.trim()) userData.client_ip_address = body.clientIp.trim();

    const items = Array.isArray(pedido.productos) ? pedido.productos : [];
    const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.cantidad) || 1), 0);

    const payload: Record<string, unknown> = {
      data: [
        {
          event_name: "Purchase",
          event_time: Math.floor(Date.now() / 1000),
          event_id: pedido.numero,
          action_source: "website",
          event_source_url: "https://floreriamiraflores.com/confirmacion",
          user_data: userData,
          custom_data: {
            currency: "PEN",
            value: Number((Number(pedido.total) || 0).toFixed(2)),
            content_type: "product",
            content_ids: Array.from(new Set(items.map((i) => i.id).filter(Boolean))),
            contents: items.map((i) => ({
              id: i.id,
              quantity: Math.max(1, Number(i.cantidad) || 1),
              item_price: Number((Number(i.precio) || 0).toFixed(2)),
            })),
            num_items: numItems,
            order_id: pedido.numero,
          },
        },
      ],
    };

    const testCode = body?.testEventCode?.trim() || defaultTestCode;
    if (testCode) {
      payload.test_event_code = testCode;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const metaRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(pixelId)}/events`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );
      const metaJson = await metaRes.json().catch(() => null);
      if (!metaRes.ok) {
        await supabase.from("pedidos").update({ meta_capi_sent_at: null }).eq("id", pedido.id);
        console.error("[meta-capi] Graph API rechazó el evento:", metaRes.status, metaJson);
        return new Response(JSON.stringify({ ok: false, status: metaRes.status, meta: metaJson }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true, sent: true, event_id: pedido.numero, meta: metaJson }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (fetchError) {
      await supabase.from("pedidos").update({ meta_capi_sent_at: null }).eq("id", pedido.id);
      console.error(
        "[meta-capi] Error de red llamando a Graph API:",
        fetchError instanceof Error ? fetchError.message : "Network error",
      );
      return new Response(JSON.stringify({ ok: false, error: "Error de red con Meta Graph API." }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.error("[meta-capi] Error inesperado:", err);
    return new Response(JSON.stringify({ error: "Error interno." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
