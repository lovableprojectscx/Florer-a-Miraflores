/**
 * Utilidades compartidas de integración Izipay (Krypton V4 / micuentaweb.pe).
 *
 * Seguridad y arquitectura:
 * - Kill Switch instantáneo por variable de entorno:
 *   `VITE_IZIPAY_ENABLED === "true"` y `VITE_IZIPAY_PUBLIC_KEY` presente.
 * - Validación criptográfica HMAC-SHA256 con Web Crypto (timing-safe).
 * - El frontend jamás decide ni envía el monto a cobrar; el monto real siempre
 *   se lee de `public.pedidos.total` en la Edge Function `create-izipay-payment`.
 */

export const IZIPAY_KRYPTON_SCRIPT_URL =
  "https://static.micuentaweb.pe/static/js/krypton-client/V4.0/stable/kr-payment-form.min.js";

export const IZIPAY_KRYPTON_CSS_URL =
  "https://static.micuentaweb.pe/static/js/krypton-client/V4.0/ext/neon-reset.min.css";

export const IZIPAY_KRYPTON_THEME_JS_URL =
  "https://static.micuentaweb.pe/static/js/krypton-client/V4.0/ext/neon.js";

export const IZIPAY_DEFAULT_TIMEOUT_MS = 12_000;

export interface IzipayPaymentTokenResponse {
  formToken: string;
  mode: "TEST" | "PRODUCTION";
  orderId: string;
  amountCents: number;
  currency: "PEN";
}

export interface IzipayVerifyResponse {
  ok: boolean;
  paid: boolean;
  alreadyPaid?: boolean;
  orderId: string;
  transactionUuid: string | null;
  message?: string;
}

export interface ParsedIzipayAnswer {
  ok: boolean;
  paid: boolean;
  orderId: string | null;
  transactionUuid: string | null;
  amountCents: number | null;
  currency: string | null;
  orderStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

/**
 * Devuelve la clave pública de Izipay configurada en el entorno (`VITE_IZIPAY_PUBLIC_KEY`).
 */
export function getIzipayPublicKey(): string {
  const key = import.meta.env.VITE_IZIPAY_PUBLIC_KEY;
  return typeof key === "string" ? key.trim() : "";
}

/**
 * Kill Switch de pasarela online:
 * Solo activa el flujo Izipay cuando `VITE_IZIPAY_ENABLED === "true"` y existe `VITE_IZIPAY_PUBLIC_KEY`.
 * Si se apaga `VITE_IZIPAY_ENABLED`, el checkout revierte automáticamente al flujo por WhatsApp.
 */
export function isIzipayEnabled(): boolean {
  return import.meta.env.VITE_IZIPAY_ENABLED === "true" && getIzipayPublicKey().length > 0;
}

/**
 * Convierte un monto en soles (ej. 129.9) a céntimos enteros (12990) sin errores de punto flotante.
 */
export function solesToCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("El monto a cobrar debe ser un número mayor a 0.");
  }
  const cents = Math.round((amount + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error("Monto en céntimos inválido.");
  }
  return cents;
}

/**
 * Valida formato estricto del número de pedido `FM-XXXXXX`.
 */
export function isValidOrderNumber(numero: string): boolean {
  return /^FM-\d{6}$/.test(numero.trim());
}

/**
 * Comparación en tiempo constante para hashes hexadecimales (evita timing attacks).
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Calcula HMAC-SHA256 en hexadecimal minúscula usando Web Crypto API.
 */
export async function computeHmacSha256Hex(payload: string, secret: string): Promise<string> {
  if (!secret) {
    throw new Error("Clave secreta HMAC vacía.");
  }
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verifica la firma `kr-hash` enviada por Izipay (`hmac-sha-256`).
 * - Para IPN/webhook: pasar `IZIPAY_PASSWORD`.
 * - Para retorno cliente (`KR.onSubmit`): pasar `IZIPAY_HMAC_KEY`.
 */
export async function verifyIzipaySignature(
  rawAnswer: string,
  hash: string,
  secret: string,
  algorithm = "sha256_hmac",
): Promise<boolean> {
  if (!rawAnswer || !hash || !secret) return false;
  if (algorithm && algorithm.toLowerCase() !== "sha256_hmac") return false;
  try {
    const expected = await computeHmacSha256Hex(rawAnswer, secret);
    return timingSafeEqualHex(expected, hash);
  } catch {
    return false;
  }
}

/**
 * Parsea y valida la respuesta JSON de Izipay (`kr-answer` o `rawClientAnswer`).
 * Valida opcionalmente el número de pedido, moneda (`PEN`) y monto exacto en céntimos.
 */
export function parseIzipayPaymentResult(
  rawAnswer: string,
  expectedOrderNumber?: string,
  expectedAmountCents?: number,
): ParsedIzipayAnswer {
  try {
    const parsed = JSON.parse(rawAnswer) as {
      orderStatus?: string;
      orderDetails?: {
        orderId?: string;
        orderTotalAmount?: number;
        orderCurrency?: string;
      };
      transactions?: Array<{
        uuid?: string;
        status?: string;
        detailedErrorCode?: string;
        errorCode?: string;
        detailedErrorMessage?: string;
        errorMessage?: string;
      }>;
    };

    const orderStatus = parsed.orderStatus ?? null;
    const orderId = parsed.orderDetails?.orderId ?? null;
    const amountCents =
      typeof parsed.orderDetails?.orderTotalAmount === "number"
        ? parsed.orderDetails.orderTotalAmount
        : null;
    const currency = parsed.orderDetails?.orderCurrency ?? null;

    const firstTx = Array.isArray(parsed.transactions) ? parsed.transactions[0] : undefined;
    const transactionUuid = firstTx?.uuid ?? null;
    const errorCode = firstTx?.detailedErrorCode ?? firstTx?.errorCode ?? null;
    const errorMessage = firstTx?.detailedErrorMessage ?? firstTx?.errorMessage ?? null;

    if (!orderId) {
      return {
        ok: false,
        paid: false,
        orderId: null,
        transactionUuid,
        amountCents,
        currency,
        orderStatus,
        errorCode: errorCode ?? "MISSING_ORDER_ID",
        errorMessage: "La respuesta de Izipay no incluye orderId.",
      };
    }

    if (expectedOrderNumber && orderId !== expectedOrderNumber) {
      return {
        ok: false,
        paid: false,
        orderId,
        transactionUuid,
        amountCents,
        currency,
        orderStatus,
        errorCode: "ORDER_MISMATCH",
        errorMessage: "El número de pedido de la transacción no coincide.",
      };
    }

    if (currency && currency !== "PEN") {
      return {
        ok: false,
        paid: false,
        orderId,
        transactionUuid,
        amountCents,
        currency,
        orderStatus,
        errorCode: "CURRENCY_MISMATCH",
        errorMessage: "La moneda de la transacción no es PEN.",
      };
    }

    if (
      typeof expectedAmountCents === "number" &&
      (amountCents === null || amountCents !== expectedAmountCents)
    ) {
      return {
        ok: false,
        paid: false,
        orderId,
        transactionUuid,
        amountCents,
        currency,
        orderStatus,
        errorCode: "AMOUNT_MISMATCH",
        errorMessage: "El monto pagado no coincide con el total del pedido.",
      };
    }

    const paid = orderStatus === "PAID";
    return {
      ok: true,
      paid,
      orderId,
      transactionUuid,
      amountCents,
      currency,
      orderStatus,
      errorCode,
      errorMessage,
    };
  } catch {
    return {
      ok: false,
      paid: false,
      orderId: null,
      transactionUuid: null,
      amountCents: null,
      currency: null,
      orderStatus: null,
      errorCode: "INVALID_JSON",
      errorMessage: "No se pudo interpretar la respuesta de la pasarela.",
    };
  }
}

/**
 * Traduce códigos de error comunes de Izipay / Krypton a mensajes claros en español.
 */
export function mapIzipayErrorToSpanish(
  errorCode?: string | null,
  rawMessage?: string | null,
): string {
  const code = (errorCode ?? "").toUpperCase();

  if (code === "TIMEOUT" || code === "ABORT_ERR") {
    return "La pasarela tardó demasiado en responder. Puedes reintentar o finalizar tu pedido por WhatsApp.";
  }
  if (code === "CLIENT_300" || code === "CLIENT_301" || code === "PSP_030") {
    return "Revisa los datos de tu tarjeta (número, fecha de vencimiento y CVV) e inténtalo nuevamente.";
  }
  if (code === "PSP_003" || code === "PSP_108" || code === "REFUSED") {
    return "Tu tarjeta fue rechazada por el banco emisor. Puedes intentar con otra tarjeta o pagar por WhatsApp (Yape/Plin).";
  }
  if (code === "PSP_010" || code === "PSP_011") {
    return "No se pudo autenticar el pago con tu banco (3D Secure). Intenta de nuevo o usa otra tarjeta.";
  }
  if (code === "CLIENT_500" || code === "INT_903" || code === "NETWORK_ERROR") {
    return "La pasarela de pagos presenta intermitencias en este momento. Puedes reintentar o finalizar por WhatsApp sin perder tu pedido.";
  }
  if (rawMessage && rawMessage.trim().length > 0 && rawMessage.length <= 180) {
    return rawMessage.trim();
  }
  return "No se pudo completar el pago con tarjeta. Puedes intentar con otra tarjeta o coordinar tu pago por WhatsApp.";
}

function getSupabaseFunctionsBaseUrl(): { baseUrl: string; anonKey: string } {
  const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!baseUrl || !anonKey) {
    throw new Error("Falta configuración de Supabase para conectar con la pasarela.");
  }
  return { baseUrl, anonKey };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = IZIPAY_DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(mapIzipayErrorToSpanish("TIMEOUT"));
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Solicita un `formToken` seguro a la Edge Function `create-izipay-payment`.
 */
export async function createIzipayPaymentToken(
  numeroPedido: string,
  options?: { email?: string; signal?: AbortSignal; timeoutMs?: number },
): Promise<IzipayPaymentTokenResponse> {
  if (!isValidOrderNumber(numeroPedido)) {
    throw new Error("Número de pedido inválido.");
  }
  const { baseUrl, anonKey } = getSupabaseFunctionsBaseUrl();
  const payload: Record<string, string> = { numeroPedido };
  if (options?.email?.trim()) {
    payload.email = options.email.trim().toLowerCase();
  }
  const res = await fetchWithTimeout(
    `${baseUrl}/functions/v1/create-izipay-payment`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
      },
      body: JSON.stringify(payload),
      signal: options?.signal,
    },
    options?.timeoutMs ?? IZIPAY_DEFAULT_TIMEOUT_MS,
  );

  const data = (await res.json().catch(() => null)) as
    (IzipayPaymentTokenResponse & { error?: string }) | null;

  if (!res.ok || !data?.formToken) {
    throw new Error(data?.error || mapIzipayErrorToSpanish("NETWORK_ERROR"));
  }
  return data;
}

/**
 * Envía la respuesta firmada de Krypton (`rawClientAnswer` + `hash`) a la Edge Function
 * `verify-izipay-payment` para validar HMAC-SHA256 y marcar el pedido como `pagado`.
 */
export async function verifyIzipayClientPayment(
  rawClientAnswer: string,
  hash: string,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<IzipayVerifyResponse> {
  const { baseUrl, anonKey } = getSupabaseFunctionsBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/functions/v1/verify-izipay-payment`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
      },
      body: JSON.stringify({ rawClientAnswer, hash }),
      signal: options?.signal,
    },
    options?.timeoutMs ?? IZIPAY_DEFAULT_TIMEOUT_MS,
  );

  const data = (await res.json().catch(() => null)) as
    (IzipayVerifyResponse & { error?: string }) | null;

  if (!res.ok || !data) {
    throw new Error(data?.error || "No se pudo verificar el pago en el servidor.");
  }
  return data;
}
