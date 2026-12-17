/**
 * Integración de Google Analytics 4 (GA4) con:
 * - Consentimiento opcional previo (Consent Mode v2: sin publicidad ni datos personales).
 * - Carga diferida del script gtag.js solo después de consentimiento explícito.
 * - Deduplicación de vistas de página en navegación SPA (`send_page_view: false` + control manual).
 * - Sanitización estricta de URLs: excluye rutas `/admin*`, parámetros de pedidos, correos,
 *   teléfonos y enlaces completos de WhatsApp.
 */

export const GA4_DEFAULT_MEASUREMENT_ID = "G-4HSLRVWWFQ";
export const GA4_CONSENT_STORAGE_KEY = "fm_ga4_consent";

export type AnalyticsConsentState = "granted" | "denied";

const MEASUREMENT_ID_RE = /^G-[A-Z0-9]+$/i;
const PRODUCTION_ANALYTICS_HOSTS = new Set([
  "floreriamiraflores.com",
  "www.floreriamiraflores.com",
]);

/** Parámetros inocuos permitidos en URLs públicas de catálogo/filtros y atribución Paid Media */
const SAFE_QUERY_PARAMS = new Set([
  "categoria",
  "ocasion",
  "precio",
  "sort",
  "orden",
  "tag",
  "pagina",
  "page",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "gbraid",
  "wbraid",
]);

/** Patrones que nunca deben enviarse a analítica (PII, pedidos, WhatsApp) */
const SENSITIVE_VALUE_RE =
  /(@|FM-\d{6}|wa\.me|whatsapp\.com|api\.whatsapp|\b9\d{8}\b|testpassword_|prodpassword_)/i;

/** Rutas donde nunca se deben enviar query strings */
const STRIP_ALL_QUERY_PREFIXES = ["/confirmacion", "/checkout"];

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let ga4Initialized = false;
let lastTrackedPagePath: string | null = null;
const trackedPurchaseIds = new Set<string>();

export interface Ga4EcommerceItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity?: number;
  item_category?: string;
}

export function getGa4MeasurementId(): string {
  const fromEnv = (import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined)?.trim();
  const candidate = fromEnv || GA4_DEFAULT_MEASUREMENT_ID;
  return MEASUREMENT_ID_RE.test(candidate) ? candidate : "";
}

export function isAllowedAnalyticsHost(hostname: string): boolean {
  return PRODUCTION_ANALYTICS_HOSTS.has(hostname.trim().toLowerCase());
}

export function shouldExcludeRoute(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase().replace(/\/+/g, "/");
  return clean === "/admin" || clean.startsWith("/admin/") || clean.startsWith("/admin-login");
}

export function shouldHideConsentBanner(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase().replace(/\/+/g, "/");
  return (
    shouldExcludeRoute(clean) || clean.startsWith("/checkout") || clean.startsWith("/confirmacion")
  );
}

/**
 * Sanitiza `pathname` y `searchStr` eliminando cualquier dato personal (email, teléfono),
 * número de pedido (`FM-XXXXXX`), tokens o parámetros no autorizados.
 */
export function sanitizeAnalyticsUrl(
  pathname: string,
  searchStr = "",
  origin = "https://floreriamiraflores.com",
): { page_path: string; page_location: string } {
  const normalizedPath = pathname.trim().replace(/\/+/g, "/").replace(/\/+$/, "") || "/";

  const lowerPath = normalizedPath.toLowerCase();
  const stripAllQuery = STRIP_ALL_QUERY_PREFIXES.some(
    (prefix) => lowerPath === prefix || lowerPath.startsWith(`${prefix}/`),
  );

  let cleanQuery = "";
  if (!stripAllQuery && searchStr) {
    const rawQuery = searchStr.startsWith("?") ? searchStr.slice(1) : searchStr;
    const incoming = new URLSearchParams(rawQuery);
    const kept = new URLSearchParams();

    for (const [key, value] of incoming.entries()) {
      const normalizedKey = key.trim().toLowerCase();
      if (!SAFE_QUERY_PARAMS.has(normalizedKey)) continue;
      if (SENSITIVE_VALUE_RE.test(value)) continue;
      kept.append(normalizedKey, value.slice(0, 80));
    }

    const serialized = kept.toString();
    if (serialized) {
      cleanQuery = `?${serialized}`;
    }
  }

  const cleanOrigin = origin.replace(/\/+$/, "");
  const page_path = `${normalizedPath}${cleanQuery}`;
  return {
    page_path,
    page_location: `${cleanOrigin}${page_path}`,
  };
}

/**
 * Impide enviar URLs completas de WhatsApp o enlaces con datos personales a GA4.
 */
export function isBlockedOutboundUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return (
    lower.includes("wa.me") ||
    lower.includes("whatsapp.com") ||
    lower.startsWith("mailto:") ||
    lower.startsWith("tel:") ||
    SENSITIVE_VALUE_RE.test(lower)
  );
}

export function getStoredAnalyticsConsent(): AnalyticsConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(GA4_CONSENT_STORAGE_KEY);
    if (stored === "granted" || stored === "denied") return stored;
    return null;
  } catch {
    return null;
  }
}

export function setStoredAnalyticsConsent(state: AnalyticsConsentState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GA4_CONSENT_STORAGE_KEY, state);
  } catch {
    // Silencioso si localStorage está bloqueado
  }
}

/**
 * Inicializa GA4 en modo estrictamente analítico (sin publicidad, sin señales de Google Ads,
 * sin personalización y con `send_page_view: false` para control SPA sin duplicados).
 * Carga automáticamente salvo que el usuario haya rechazado cookies explícitamente ("denied").
 */
export function initGa4WithConsent(options?: { forceHost?: boolean }): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;

  const measurementId = getGa4MeasurementId();
  if (!measurementId) return false;

  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) {
    return false;
  }

  if (ga4Initialized) return true;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    // gtag.js exige empujar el objeto `arguments` (no un Array de rest params),
    // de lo contrario ignora silenciosamente los comandos en dataLayer.
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer?.push(arguments);
    };
  }

  // Consent Mode v2: publicidad y datos de anuncios siempre denegados
  window.gtag("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "granted",
    security_storage: "granted",
  });

  window.gtag("consent", "update", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });

  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    anonymize_ip: true,
  });

  const scriptSrc = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  if (!document.querySelector(`script[src="${scriptSrc}"]`)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = scriptSrc;
    document.head.appendChild(script);
  }

  ga4Initialized = true;
  return true;
}

export function revokeGa4Consent(): void {
  setStoredAnalyticsConsent("denied");
  lastTrackedPagePath = null;
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    window.gtag("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
}

/**
 * Envía un único `page_view` sanitizado por ruta SPA, evitando duplicados en re-renders.
 */
export function trackGa4PageView(
  pathname: string,
  searchStr = "",
  options?: { title?: string; forceHost?: boolean },
): boolean {
  if (typeof window === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;
  if (shouldExcludeRoute(pathname)) return false;
  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) return false;

  if (!ga4Initialized) {
    const ok = initGa4WithConsent({ forceHost: options?.forceHost });
    if (!ok) return false;
  }

  if (typeof window.gtag !== "function") return false;

  const { page_path, page_location } = sanitizeAnalyticsUrl(
    pathname,
    searchStr,
    window.location.origin,
  );

  if (lastTrackedPagePath === page_path) {
    return false;
  }
  lastTrackedPagePath = page_path;

  window.gtag("event", "page_view", {
    page_path,
    page_location,
    page_title: options?.title ?? (typeof document !== "undefined" ? document.title : ""),
  });

  return true;
}

function ensureGa4Ready(options?: { forceHost?: boolean }): boolean {
  if (typeof window === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;
  if (shouldExcludeRoute(window.location.pathname)) return false;
  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) return false;
  if (!ga4Initialized) {
    const ok = initGa4WithConsent({ forceHost: options?.forceHost });
    if (!ok) return false;
  }
  return typeof window.gtag === "function";
}

function normalizeItems(items: Ga4EcommerceItem[]) {
  return items.map((item) => ({
    item_id: item.item_id,
    item_name: item.item_name.slice(0, 100),
    price: Number(item.price) || 0,
    quantity: item.quantity ?? 1,
    ...(item.item_category ? { item_category: item.item_category.slice(0, 60) } : {}),
  }));
}

export function trackGa4ViewItem(
  item: Ga4EcommerceItem,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureGa4Ready(options)) return false;
  window.gtag?.("event", "view_item", {
    currency: "PEN",
    value: Number(item.price) || 0,
    items: normalizeItems([item]),
  });
  return true;
}

export function trackGa4AddToCart(
  item: Ga4EcommerceItem,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureGa4Ready(options)) return false;
  const qty = item.quantity ?? 1;
  window.gtag?.("event", "add_to_cart", {
    currency: "PEN",
    value: Number(((Number(item.price) || 0) * qty).toFixed(2)),
    items: normalizeItems([{ ...item, quantity: qty }]),
  });
  return true;
}

export function trackGa4BeginCheckout(
  items: Ga4EcommerceItem[],
  value: number,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureGa4Ready(options)) return false;
  window.gtag?.("event", "begin_checkout", {
    currency: "PEN",
    value: Number(value.toFixed(2)),
    items: normalizeItems(items),
  });
  return true;
}

export function trackGa4Purchase(
  params: {
    transactionId: string;
    value: number;
    shipping?: number;
    items: Ga4EcommerceItem[];
    paymentType?: string;
  },
  options?: { forceHost?: boolean },
): boolean {
  if (!params.transactionId || trackedPurchaseIds.has(params.transactionId)) return false;
  if (!ensureGa4Ready(options)) return false;
  trackedPurchaseIds.add(params.transactionId);
  window.gtag?.("event", "purchase", {
    transaction_id: params.transactionId,
    currency: "PEN",
    value: Number(params.value.toFixed(2)),
    shipping: Number((params.shipping ?? 0).toFixed(2)),
    payment_type: params.paymentType ?? "whatsapp",
    items: normalizeItems(params.items),
  });
  return true;
}

export function trackGa4WhatsappLead(
  params: {
    source: string;
    value?: number;
    items?: Ga4EcommerceItem[];
  },
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureGa4Ready(options)) return false;
  window.gtag?.("event", "generate_lead", {
    currency: "PEN",
    method: "whatsapp",
    lead_source: params.source,
    ...(typeof params.value === "number" ? { value: Number(params.value.toFixed(2)) } : {}),
    ...(params.items && params.items.length > 0 ? { items: normalizeItems(params.items) } : {}),
  });
  return true;
}

/** Solo para tests unitarios */
export function __resetGa4StateForTests(): void {
  ga4Initialized = false;
  lastTrackedPagePath = null;
  trackedPurchaseIds.clear();
}
