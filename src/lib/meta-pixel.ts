/**
 * Integración de Meta Pixel (Facebook Pixel) para Florería Miraflores:
 * - Pixel ID configurable vía `VITE_META_PIXEL_ID` (default oficial: `1571387174798452`).
 * - Solo activo en hosts de producción (`floreriamiraflores.com`) y excluye `/admin*`.
 * - Respeta el consentimiento del usuario (`fm_ga4_consent`).
 * - Carga diferida (`async`) de `fbevents.js` para no impactar LCP / Core Web Vitals.
 * - Deduplicación en `PageView` (SPA) y `Purchase` (`eventID = FM-XXXXXX`, listo para CAPI futuro).
 * - Moneda estricta `PEN`, sin enviar PII en claro.
 */

import {
  getStoredAnalyticsConsent,
  isAllowedAnalyticsHost,
  sanitizeAnalyticsUrl,
  shouldExcludeRoute,
} from "@/lib/ga4";

export const META_PIXEL_DEFAULT_ID = "1571387174798452";
export const META_PIXEL_SCRIPT_URL = "https://connect.facebook.net/en_US/fbevents.js";
const FBC_STORAGE_KEY = "fm_meta_fbc_v1";
const FBC_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 días (estándar Meta)

const PIXEL_ID_RE = /^\d{10,20}$/;

type FbqFunction = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  push?: (...args: unknown[]) => void;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
  }
}

export interface MetaPixelItem {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  category?: string;
}

let metaPixelInitialized = false;
let lastTrackedPath: string | null = null;
const trackedPurchaseIds = new Set<string>();

export function getMetaPixelId(): string {
  const fromEnv = (import.meta.env.VITE_META_PIXEL_ID as string | undefined)?.trim();
  const candidate = fromEnv || META_PIXEL_DEFAULT_ID;
  return PIXEL_ID_RE.test(candidate) ? candidate : "";
}

/**
 * Inicializa la cola `window.fbq`, ejecuta `fbq('init', pixelId)` e inyecta `fbevents.js`.
 * No dispara `PageView` automáticamente para evitar duplicados en navegación SPA.
 */
export function initMetaPixel(options?: { forceHost?: boolean }): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;

  const pixelId = getMetaPixelId();
  if (!pixelId) return false;

  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) {
    return false;
  }

  if (metaPixelInitialized) return true;

  if (typeof window.fbq !== "function") {
    const fbqStub: FbqFunction = function fbq() {
      if (fbqStub.callMethod) {
        // fbevents.js exige pasar el objeto `arguments` con .apply(fbqStub, arguments)
        // eslint-disable-next-line prefer-rest-params, prefer-spread
        fbqStub.callMethod.apply(fbqStub, arguments as unknown as unknown[]);
      } else {
        // eslint-disable-next-line prefer-rest-params
        fbqStub.queue?.push(arguments);
      }
    };
    fbqStub.push = fbqStub;
    fbqStub.loaded = true;
    fbqStub.version = "2.0";
    fbqStub.queue = [];
    window.fbq = fbqStub;
    if (!window._fbq) window._fbq = fbqStub;
  }

  window.fbq("init", pixelId);

  if (!document.querySelector(`script[src="${META_PIXEL_SCRIPT_URL}"]`)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = META_PIXEL_SCRIPT_URL;
    document.head.appendChild(script);
  }

  metaPixelInitialized = true;
  return true;
}

export function revokeMetaPixelConsent(): void {
  lastTrackedPath = null;
  if (typeof window !== "undefined" && typeof window.fbq === "function") {
    window.fbq("consent", "revoke");
  }
}

function ensureMetaPixelReady(options?: { forceHost?: boolean }): boolean {
  if (typeof window === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;
  if (shouldExcludeRoute(window.location.pathname)) return false;
  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) return false;
  if (!metaPixelInitialized) {
    const ok = initMetaPixel({ forceHost: options?.forceHost });
    if (!ok) return false;
  }
  // Garantiza que el primer PageView siempre anteceda a ViewContent/AddToCart/Purchase
  // incluso en cargas directas (ej. landing directa en /producto/<slug>)
  if (lastTrackedPath === null) {
    trackMetaPageView(window.location.pathname, window.location.search, options);
  }
  return typeof window.fbq === "function";
}

/**
 * Envía un único `PageView` por ruta SPA, excluyendo `/admin*`.
 */
export function trackMetaPageView(
  pathname: string,
  searchStr = "",
  options?: { forceHost?: boolean },
): boolean {
  if (typeof window === "undefined") return false;
  if (getStoredAnalyticsConsent() === "denied") return false;
  if (shouldExcludeRoute(pathname)) return false;
  if (!options?.forceHost && !isAllowedAnalyticsHost(window.location.hostname)) return false;

  if (!metaPixelInitialized) {
    const ok = initMetaPixel({ forceHost: options?.forceHost });
    if (!ok) return false;
  }
  if (typeof window.fbq !== "function") return false;

  const { page_path } = sanitizeAnalyticsUrl(pathname, searchStr, window.location.origin);
  if (lastTrackedPath === page_path) {
    return false;
  }
  lastTrackedPath = page_path;

  window.fbq("track", "PageView");
  return true;
}

export function trackMetaViewContent(
  item: MetaPixelItem,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureMetaPixelReady(options)) return false;
  const price = Number(item.price) || 0;
  window.fbq!("track", "ViewContent", {
    content_ids: [item.id],
    content_name: item.name.slice(0, 100),
    content_type: "product",
    ...(item.category ? { content_category: item.category.slice(0, 60) } : {}),
    value: Number(price.toFixed(2)),
    currency: "PEN",
  });
  return true;
}

export function trackMetaAddToCart(
  item: MetaPixelItem,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureMetaPixelReady(options)) return false;
  const qty = Math.max(1, Number(item.quantity ?? 1) || 1);
  const price = Number(item.price) || 0;
  window.fbq!("track", "AddToCart", {
    content_ids: [item.id],
    content_name: item.name.slice(0, 100),
    content_type: "product",
    contents: [{ id: item.id, quantity: qty, item_price: Number(price.toFixed(2)) }],
    value: Number((price * qty).toFixed(2)),
    currency: "PEN",
  });
  return true;
}

export function trackMetaInitiateCheckout(
  items: MetaPixelItem[],
  value: number,
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureMetaPixelReady(options) || items.length === 0) return false;
  const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity ?? 1) || 1), 0);
  window.fbq!("track", "InitiateCheckout", {
    content_ids: Array.from(new Set(items.map((i) => i.id))),
    content_type: "product",
    contents: items.map((i) => ({
      id: i.id,
      quantity: Math.max(1, Number(i.quantity ?? 1) || 1),
      item_price: Number((Number(i.price) || 0).toFixed(2)),
    })),
    num_items: numItems,
    value: Number((Number(value) || 0).toFixed(2)),
    currency: "PEN",
  });
  return true;
}

export function trackMetaContact(
  params: { source: string; value?: number; items?: MetaPixelItem[] },
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureMetaPixelReady(options)) return false;
  window.fbq!("track", "Contact", {
    content_name: params.source.slice(0, 60),
    ...(params.items && params.items.length > 0
      ? { content_ids: params.items.map((i) => i.id), content_type: "product" }
      : {}),
    ...(typeof params.value === "number" && params.value > 0
      ? { value: Number(params.value.toFixed(2)), currency: "PEN" }
      : {}),
  });
  return true;
}

export function trackMetaPurchase(
  params: {
    transactionId: string;
    value: number;
    items: MetaPixelItem[];
  },
  options?: { forceHost?: boolean },
): boolean {
  if (!ensureMetaPixelReady(options)) return false;
  const cleanId = params.transactionId.trim();
  if (!cleanId || trackedPurchaseIds.has(cleanId)) return false;
  const purchaseStorageKey = `fm_meta_purchase_${cleanId}`;
  try {
    if (window.sessionStorage.getItem(purchaseStorageKey) === "1") {
      trackedPurchaseIds.add(cleanId);
      return false;
    }
    window.sessionStorage.setItem(purchaseStorageKey, "1");
  } catch {
    // Silencioso si sessionStorage no está disponible
  }
  trackedPurchaseIds.add(cleanId);

  const numItems = params.items.reduce(
    (sum, i) => sum + Math.max(1, Number(i.quantity ?? 1) || 1),
    0,
  );

  window.fbq!(
    "track",
    "Purchase",
    {
      content_ids: Array.from(new Set(params.items.map((i) => i.id))),
      content_type: "product",
      contents: params.items.map((i) => ({
        id: i.id,
        quantity: Math.max(1, Number(i.quantity ?? 1) || 1),
        item_price: Number((Number(i.price) || 0).toFixed(2)),
      })),
      num_items: numItems,
      value: Number((Number(params.value) || 0).toFixed(2)),
      currency: "PEN",
    },
    { eventID: cleanId },
  );
  return true;
}

export function __resetMetaPixelForTests(): void {
  metaPixelInitialized = false;
  lastTrackedPath = null;
  trackedPurchaseIds.clear();
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const prefix = `${name}=`;
  for (const rawPart of document.cookie.split(";")) {
    const part = rawPart.trim();
    if (part.startsWith(prefix)) {
      const value = part.slice(prefix.length).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

/**
 * Si la URL actual trae `fbclid`, construye y persiste el valor `_fbc` oficial de Meta
 * (`fb.1.<timestamp_ms>.<fbclid>`) por 90 días en `localStorage` y cookie first-party
 * para sobrevivir cambios de pestaña e iOS/Safari.
 */
export function captureFbclidFromUrl(searchStr?: string): string | null {
  if (typeof window === "undefined") return null;
  if (getStoredAnalyticsConsent() === "denied") return null;
  const raw = searchStr ?? window.location.search ?? "";
  if (!raw) return null;
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const fbclid = params.get("fbclid")?.trim();
  if (!fbclid || fbclid.length > 250) return null;
  const now = Date.now();
  const fbc = `fb.1.${now}.${fbclid}`;
  try {
    window.localStorage.setItem(
      FBC_STORAGE_KEY,
      JSON.stringify({ value: fbc, expiresAt: now + FBC_TTL_MS }),
    );
  } catch {
    // Silencioso si localStorage no está disponible
  }
  if (typeof document !== "undefined") {
    try {
      const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `_fbc=${encodeURIComponent(fbc)}; Max-Age=7776000; Path=/; SameSite=Lax${secureFlag}`;
    } catch {
      // Silencioso si cookies están bloqueadas
    }
  }
  return fbc;
}

/**
 * Devuelve `_fbp`, `_fbc` y `client_user_agent` para guardar en el pedido y enviar
 * desde el servidor a Meta Conversions API (CAPI) elevando Event Match Quality.
 * Respeta explícitamente `consent === "denied"`.
 */
export function getMetaAttributionContext(): {
  fbp: string | null;
  fbc: string | null;
  client_user_agent: string | null;
} {
  if (typeof window === "undefined" || getStoredAnalyticsConsent() === "denied") {
    return { fbp: null, fbc: null, client_user_agent: null };
  }
  const fbp = readCookie("_fbp");
  let fbc = readCookie("_fbc");
  if (!fbc) {
    try {
      const storedRaw = window.localStorage.getItem(FBC_STORAGE_KEY);
      if (storedRaw) {
        const parsed = JSON.parse(storedRaw) as { value?: string; expiresAt?: number };
        if (parsed?.value && (!parsed.expiresAt || parsed.expiresAt > Date.now())) {
          fbc = parsed.value;
        } else {
          window.localStorage.removeItem(FBC_STORAGE_KEY);
        }
      }
    } catch {
      fbc = null;
    }
  }
  if (!fbc) {
    fbc = captureFbclidFromUrl(window.location.search);
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent?.slice(0, 500) || null : null;
  return {
    fbp: fbp ? fbp.slice(0, 200) : null,
    fbc: fbc ? fbc.slice(0, 300) : null,
    client_user_agent: ua,
  };
}
