/**
 * Captura first-touch de la vía de llegada (atribución comercial) del cliente
 * para mostrar en correos de pedido, `/admin/pedidos` y exportación CSV
 * cómo llegó el comprador a Florería Miraflores.
 */

const ATTRIBUTION_STORAGE_KEY = "fm_order_attribution_v1";

export interface OrderAttribution {
  canal_origen: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

function cleanParam(val: string | null, maxLen: number): string | null {
  const trimmed = (val ?? "").trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

/**
 * Resuelve una etiqueta legible en español a partir de parámetros de campaña y referrer.
 */
export function resolveCanalOrigen(input: {
  utm_source?: string | null;
  utm_medium?: string | null;
  fbclid?: string | null;
  gclid?: string | null;
  ttclid?: string | null;
  referrer?: string | null;
  currentHost?: string | null;
}): string {
  const src = (input.utm_source ?? "").trim().toLowerCase();
  const med = (input.utm_medium ?? "").trim().toLowerCase();
  const hasPaidMedium = /(cpc|ppc|paid|ads|paidsocial|paid_social|display|meta)/.test(med);

  if (src) {
    if (src === "ig" || src.includes("instagram")) {
      return hasPaidMedium || input.fbclid ? "Meta Ads · Instagram" : "Instagram";
    }
    if (src === "fb" || src.includes("facebook") || src.includes("meta")) {
      return hasPaidMedium || input.fbclid ? "Meta Ads · Facebook" : "Facebook";
    }
    if (src.includes("google")) {
      return hasPaidMedium || input.gclid ? "Google Ads" : "Google";
    }
    if (src.includes("tiktok") || src === "tt") {
      return hasPaidMedium || input.ttclid ? "TikTok Ads" : "TikTok";
    }
    if (src.includes("whatsapp") || src === "wa") {
      return "WhatsApp";
    }
    if (src.includes("email") || src.includes("mail")) {
      return "Email Marketing";
    }
    const pretty = src.charAt(0).toUpperCase() + src.slice(1);
    return med ? `${pretty} (${med})` : pretty;
  }

  if (input.fbclid?.trim()) return "Meta Ads";
  if (input.gclid?.trim()) return "Google Ads";
  if (input.ttclid?.trim()) return "TikTok Ads";

  const rawRef = (input.referrer ?? "").trim();
  if (rawRef) {
    try {
      const refUrl = new URL(rawRef);
      const refHost = refUrl.hostname.toLowerCase().replace(/^www\./, "");
      const ownHost = (input.currentHost ?? "").toLowerCase().replace(/^www\./, "");
      if (refHost && refHost !== ownHost && !refHost.endsWith("floreriamiraflores.com")) {
        if (refHost.includes("instagram.com")) return "Instagram";
        if (refHost.includes("facebook.com") || refHost.includes("fb.com")) return "Facebook";
        if (refHost.includes("google.")) return "Google (Orgánico)";
        if (refHost.includes("tiktok.com")) return "TikTok";
        if (refHost.includes("whatsapp.com") || refHost.includes("wa.me")) return "WhatsApp";
        if (refHost.includes("bing.com")) return "Bing";
        return `Referido (${refHost})`;
      }
    } catch {
      // Referrer no es URL válida — ignorar
    }
  }

  return "Web directa";
}

/**
 * Captura y persiste la atribución de llegada en `sessionStorage` (first-touch con prioridad a
 * campañas pagadas/UTM si el usuario entra primero directo y luego hace clic en un anuncio).
 */
export function captureOrderAttribution(searchStr?: string, referrer?: string): OrderAttribution {
  const fallback: OrderAttribution = {
    canal_origen: "Web directa",
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
  };

  if (typeof window === "undefined") return fallback;

  const rawSearch = searchStr ?? window.location.search ?? "";
  const params = new URLSearchParams(rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch);
  const utm_source = cleanParam(params.get("utm_source"), 100);
  const utm_medium = cleanParam(params.get("utm_medium"), 100);
  const utm_campaign = cleanParam(params.get("utm_campaign"), 120);
  const fbclid = cleanParam(params.get("fbclid"), 200);
  const gclid = cleanParam(
    params.get("gclid") ?? params.get("gbraid") ?? params.get("wbraid"),
    200,
  );
  const ttclid = cleanParam(params.get("ttclid"), 200);
  const docRef = referrer ?? (typeof document !== "undefined" ? document.referrer : "");

  const hasExplicitCampaign = Boolean(utm_source || fbclid || gclid || ttclid);
  const existing = getStoredOrderAttribution();

  // Si ya tenemos una atribución guardada y la navegación actual no trae nueva campaña, preservarla
  if (existing && !hasExplicitCampaign) {
    return existing;
  }

  const canal_origen = resolveCanalOrigen({
    utm_source,
    utm_medium,
    fbclid,
    gclid,
    ttclid,
    referrer: docRef,
    currentHost: window.location.hostname,
  });

  const computed: OrderAttribution = {
    canal_origen,
    utm_source,
    utm_medium,
    utm_campaign,
  };

  try {
    window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(computed));
  } catch {
    // Silencioso si sessionStorage no está disponible
  }

  return computed;
}

export function getStoredOrderAttribution(): OrderAttribution | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OrderAttribution>;
    if (typeof parsed?.canal_origen === "string" && parsed.canal_origen.trim()) {
      return {
        canal_origen: parsed.canal_origen.trim().slice(0, 120),
        utm_source: cleanParam(parsed.utm_source ?? null, 100),
        utm_medium: cleanParam(parsed.utm_medium ?? null, 100),
        utm_campaign: cleanParam(parsed.utm_campaign ?? null, 120),
      };
    }
  } catch {
    // Silencioso
  }
  return null;
}
