/**
 * Utilidades compartidas y puras para Meta Conversions API (CAPI) — Server-Side.
 *
 * - Normalización y hash SHA-256 (Web Crypto) de parámetros PII (`em`, `ph`, `fn`, `ln`, `ct`, `country`)
 *   según especificación oficial de Meta Graph API v21.0.
 * - Construcción del payload `Purchase` con `event_id = FM-XXXXXX` para deduplicación 1:1
 *   con el evento de navegador (`fbq('track', 'Purchase', ..., { eventID: 'FM-XXXXXX' })`).
 */

export const META_CAPI_GRAPH_VERSION = "v21.0";
export const META_CAPI_DEFAULT_PIXEL_ID = "1571387174798452";

export interface MetaCapiProduct {
  id: string;
  nombre?: string;
  precio: number;
  cantidad: number;
}

export interface MetaCapiOrderInput {
  numero: string;
  email?: string | null;
  telefono?: string | null;
  nombre_cliente?: string | null;
  total: number;
  productos: MetaCapiProduct[];
  fbp?: string | null;
  fbc?: string | null;
  client_user_agent?: string | null;
  client_ip_address?: string | null;
  event_source_url?: string;
  event_time?: number;
  test_event_code?: string | null;
}

/**
 * Normaliza texto para hashing de Meta (minúsculas, sin acentos, sin caracteres especiales).
 */
export function normalizeMetaText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Normaliza un correo electrónico según Meta CAPI (minúsculas sin espacios).
 */
export function normalizeMetaEmail(email: string | null | undefined): string {
  if (!email) return "";
  return email.trim().toLowerCase();
}

/**
 * Normaliza un teléfono peruano a formato internacional sin '+' ni ceros iniciales (ej. `51999600482`).
 */
export function normalizeMetaPhonePE(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "";
  if (digits.length === 9 && digits.startsWith("9")) {
    return `51${digits}`;
  }
  return digits;
}

/**
 * Divide un nombre completo en primer nombre (`fn`) y apellido (`ln`) normalizados.
 */
export function splitMetaName(fullName: string | null | undefined): { fn: string; ln: string } {
  if (!fullName) return { fn: "", ln: "" };
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { fn: "", ln: "" };
  const fn = normalizeMetaText(parts[0]);
  const ln = normalizeMetaText(parts.slice(1).join(" "));
  return { fn, ln };
}

/**
 * Calcula SHA-256 en hexadecimal minúscula usando Web Crypto API.
 */
export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Construye el payload oficial de Meta Conversions API (`Purchase`) listo para POST.
 */
export async function buildMetaCapiPurchasePayload(
  input: MetaCapiOrderInput,
): Promise<Record<string, unknown>> {
  const emailNorm = normalizeMetaEmail(input.email);
  const phoneNorm = normalizeMetaPhonePE(input.telefono);
  const { fn, ln } = splitMetaName(input.nombre_cliente);

  const [emHash, phHash, fnHash, lnHash, ctHash, countryHash] = await Promise.all([
    emailNorm ? sha256Hex(emailNorm) : Promise.resolve(""),
    phoneNorm ? sha256Hex(phoneNorm) : Promise.resolve(""),
    fn ? sha256Hex(fn) : Promise.resolve(""),
    ln ? sha256Hex(ln) : Promise.resolve(""),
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
  if (input.fbp?.trim()) userData.fbp = input.fbp.trim();
  if (input.fbc?.trim()) userData.fbc = input.fbc.trim();
  if (input.client_user_agent?.trim()) userData.client_user_agent = input.client_user_agent.trim();
  if (input.client_ip_address?.trim()) userData.client_ip_address = input.client_ip_address.trim();

  const items = Array.isArray(input.productos) ? input.productos : [];
  const numItems = items.reduce((sum, item) => sum + Math.max(1, Number(item.cantidad) || 1), 0);

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: "Purchase",
        event_time: input.event_time ?? Math.floor(Date.now() / 1000),
        event_id: input.numero.trim(),
        action_source: "website",
        event_source_url: input.event_source_url ?? "https://floreriamiraflores.com/confirmacion",
        user_data: userData,
        custom_data: {
          currency: "PEN",
          value: Number((Number(input.total) || 0).toFixed(2)),
          content_type: "product",
          content_ids: Array.from(new Set(items.map((item) => item.id).filter(Boolean))),
          contents: items.map((item) => ({
            id: item.id,
            quantity: Math.max(1, Number(item.cantidad) || 1),
            item_price: Number((Number(item.precio) || 0).toFixed(2)),
          })),
          num_items: numItems,
          order_id: input.numero.trim(),
        },
      },
    ],
  };

  if (input.test_event_code?.trim()) {
    payload.test_event_code = input.test_event_code.trim();
  }

  return payload;
}
