import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { resolveLegacyRedirect } from "./lib/legacy-redirects";
import { clearQueryCache } from "./lib/queries";
import { generateSitemapXml } from "./lib/sitemap";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m as { default?: ServerEntry }).default ?? (m as unknown as ServerEntry),
    );
  }
  return serverEntryPromise;
}

function brandedErrorResponse(): Response {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isCatastrophicSsrErrorBody(body: string, responseStatus: number): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }

  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return false;
  }

  const fields = payload as Record<string, unknown>;
  const expectedKeys = new Set(["message", "status", "unhandled"]);
  if (!Object.keys(fields).every((key) => expectedKeys.has(key))) {
    return false;
  }

  return (
    fields.unhandled === true &&
    fields.message === "HTTPError" &&
    (fields.status === undefined || fields.status === responseStatus)
  );
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isCatastrophicSsrErrorBody(body, response.status)) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return brandedErrorResponse();
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.micuentaweb.pe https://api.micuentaweb.pe https://secure.micuentaweb.pe https://*.online-metrix.net https://www.googletagmanager.com https://connect.facebook.net https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://static.micuentaweb.pe https://secure.micuentaweb.pe https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com https://static.micuentaweb.pe; img-src 'self' data: blob: https://floreriamiraflores.b-cdn.net https://sdrkiomeesoctsxeidmu.supabase.co https://static.micuentaweb.pe https://secure.micuentaweb.pe https://*.online-metrix.net https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.facebook.com; connect-src 'self' https://sdrkiomeesoctsxeidmu.supabase.co wss://sdrkiomeesoctsxeidmu.supabase.co https://api.micuentaweb.pe https://static.micuentaweb.pe https://secure.micuentaweb.pe https://*.online-metrix.net https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.facebook.com https://connect.facebook.net https://cloudflareinsights.com; frame-src 'self' https:; form-action 'self' https://api.micuentaweb.pe https://secure.micuentaweb.pe https://www.facebook.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests",
};

const BYPASS_PARAMS = new Set(["preview", "nocache", "v", "t", "fresh"]);
const TRACKING_PARAMS_TO_STRIP = new Set([
  "fbclid",
  "gclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "ttclid",
  "mc_cid",
  "mc_eid",
  "igshid",
]);
const CANONICAL_HOST = "floreriamiraflores.com";

/**
 * Normaliza la URL para la clave del Edge Cache descartando parámetros de atribución
 * publicitaria (`utm_*`, `fbclid`, `gclid`, etc.) que fragmentan la caché en campañas pagadas.
 */
export function buildNormalizedEdgeCacheUrl(url: URL): string {
  const normalized = new URL(url.toString());
  const keysToDelete: string[] = [];
  for (const key of normalized.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS_TO_STRIP.has(lower)) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    normalized.searchParams.delete(key);
  }
  normalized.searchParams.sort();
  return normalized.toString();
}

type CfExecutionContext = {
  waitUntil?: (promise: Promise<unknown>) => void;
};

function getDefaultEdgeCache(): Cache | null {
  if (typeof caches === "undefined") return null;
  const cfCaches = caches as unknown as { default?: Cache };
  return cfCaches.default ?? null;
}

export function isCacheablePublicRequest(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;

  const url = new URL(request.url);
  const pathOnly = url.pathname.replace(/\/{2,}/g, "/").toLowerCase();
  const isPrivate =
    pathOnly.startsWith("/admin") ||
    pathOnly.startsWith("/api/admin") ||
    pathOnly.startsWith("/checkout") ||
    pathOnly.startsWith("/confirmacion");
  if (isPrivate) return false;

  for (const key of url.searchParams.keys()) {
    if (BYPASS_PARAMS.has(key.toLowerCase())) {
      return false;
    }
  }

  const cookieHeader = request.headers.get("cookie") ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  if (cookieHeader.includes("sb-") || cookieHeader.includes("admin") || Boolean(authHeader)) {
    return false;
  }

  return true;
}

export function resolveEdgeCacheControl(request: Request, status: number): string {
  if (status === 200 && isCacheablePublicRequest(request)) {
    const pathOnly = new URL(request.url).pathname.replace(/\/{2,}/g, "/").toLowerCase();
    if (pathOnly === "/sitemap.xml") {
      return "public, max-age=0, must-revalidate, s-maxage=3600, stale-while-revalidate=86400";
    }
    const maxAgeSec = pathOnly === "/catalogo" ? 180 : 300;
    return `public, max-age=0, must-revalidate, s-maxage=${maxAgeSec}, stale-while-revalidate=86400`;
  }

  return "private, no-cache, no-store, must-revalidate";
}

const DEFAULT_PURGE_PATHS = [
  "/",
  "/catalogo",
  "/resenas",
  "/recuerdos",
  "/nosotros",
  "/terminos",
  "/privacidad",
  "/cambios-y-devoluciones",
  "/sitemap.xml",
] as const;

async function verifyAdminBearerToken(authHeader: string): Promise<boolean> {
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const token = match[1].trim();
  if (!token) return false;

  const supabaseUrl = (
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
    "https://sdrkiomeesoctsxeidmu.supabase.co"
  ).replace(/\/+$/, "");
  const anonKey = (
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNkcmtpb21lZXNvY3RzeGVpZG11Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5NzA4MjcsImV4cCI6MjA4OTU0NjgyN30.X80aM0jR_k1zS81P4_4x3V5P1F8h1Y3K2yY8gN3t6hA"
  ).trim();

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) return false;
    const user = (await userRes.json().catch(() => null)) as { id?: string } | null;
    const userId = user?.id?.trim();
    if (!userId) return false;

    const adminRes = await fetch(
      `${supabaseUrl}/rest/v1/admins?select=user_id&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (!adminRes.ok) return false;
    const rows = (await adminRes.json().catch(() => null)) as Array<{ user_id?: string }> | null;
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

async function handleAdminPurgeCache(request: Request, url: URL): Promise<Response> {
  if (request.method !== "POST") {
    return applyResponseHeaders(
      new Response(JSON.stringify({ error: "Método no permitido" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      }),
      request,
    );
  }

  const isAdmin = await verifyAdminBearerToken(request.headers.get("authorization") ?? "");
  if (!isAdmin) {
    return applyResponseHeaders(
      new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
      request,
    );
  }

  // 1. Limpiar caché en memoria SSR del Worker
  clearQueryCache();

  // 2. Limpiar Edge Cache (caches.default) para rutas públicas principales y rutas indicadas
  const body = (await request.json().catch(() => null)) as { paths?: unknown } | null;
  const extraPaths = Array.isArray(body?.paths)
    ? body.paths
        .filter(
          (p): p is string =>
            typeof p === "string" &&
            p.startsWith("/") &&
            !p.startsWith("//") &&
            !p.includes("\\") &&
            p.length <= 200,
        )
        .slice(0, 30)
    : [];

  const uniquePaths = Array.from(new Set<string>([...DEFAULT_PURGE_PATHS, ...extraPaths]));
  const edgeCache = getDefaultEdgeCache();
  let purged = 0;

  if (edgeCache && typeof edgeCache.delete === "function") {
    const results = await Promise.all(
      uniquePaths.map((p) => {
        try {
          const target = new URL(p, url.origin);
          if (target.origin !== url.origin) return Promise.resolve(false);
          return edgeCache
            .delete(new Request(buildNormalizedEdgeCacheUrl(target), { method: "GET" }))
            .catch(() => false);
        } catch {
          return Promise.resolve(false);
        }
      }),
    );
    purged = results.filter(Boolean).length;
  }

  return applyResponseHeaders(
    new Response(JSON.stringify({ ok: true, purged, checked: uniquePaths.length }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    }),
    request,
  );
}

export function applyResponseHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);

  if (!headers.has("cache-control")) {
    headers.set("Cache-Control", resolveEdgeCacheControl(request, response.status));
  }

  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }

  const host = (request.headers.get("x-forwarded-host") || new URL(request.url).hostname)
    .toLowerCase()
    .split(":")[0];
  if (host.endsWith(".workers.dev") || host.endsWith(".vercel.app")) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function storeInEdgeCache(
  edgeCache: Cache,
  cacheKey: Request,
  response: Response,
  ctx: unknown,
): void {
  const putPromise = edgeCache.put(cacheKey, response.clone()).catch(() => {});
  const execCtx = ctx as CfExecutionContext | undefined;
  if (execCtx && typeof execCtx.waitUntil === "function") {
    execCtx.waitUntil(putPromise);
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);

      // Redirección canónica 301 de www.floreriamiraflores.com al dominio raíz
      if (url.hostname.toLowerCase() === `www.${CANONICAL_HOST}`) {
        const canonicalTarget = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
        return applyResponseHeaders(
          new Response(null, {
            status: 301,
            headers: {
              Location: canonicalTarget,
              "Cache-Control": "public, max-age=86400, s-maxage=86400",
            },
          }),
          request,
        );
      }

      // Purga autenticada de caché Edge + SSR invocada desde el Panel Admin al guardar cambios
      if (url.pathname === "/api/admin/purge-cache") {
        return handleAdminPurgeCache(request, url);
      }

      const redirectTarget = resolveLegacyRedirect(url.pathname);
      if (redirectTarget) {
        const legacyUrl = new URL(redirectTarget, url.origin);
        if (url.search) {
          legacyUrl.search = url.search;
        }
        return applyResponseHeaders(
          new Response(null, {
            status: 301,
            headers: {
              Location: legacyUrl.toString(),
              "Cache-Control": "public, max-age=86400, s-maxage=86400",
            },
          }),
          request,
        );
      }

      const edgeCache = isCacheablePublicRequest(request) ? getDefaultEdgeCache() : null;
      const cacheKey = edgeCache
        ? new Request(buildNormalizedEdgeCacheUrl(url), { method: "GET" })
        : null;

      if (edgeCache && cacheKey) {
        const cached = await edgeCache.match(cacheKey);
        if (cached) {
          const hitHeaders = new Headers(cached.headers);
          hitHeaders.set("X-Edge-Cache", "HIT");
          return new Response(request.method === "HEAD" ? null : cached.body, {
            status: cached.status,
            statusText: cached.statusText,
            headers: hitHeaders,
          });
        }
      }

      if (url.pathname === "/sitemap.xml") {
        const xml = await generateSitemapXml();
        const sitemapRes = applyResponseHeaders(
          new Response(xml, {
            status: 200,
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control":
                "public, max-age=0, must-revalidate, s-maxage=3600, stale-while-revalidate=86400",
            },
          }),
          request,
        );
        if (edgeCache && cacheKey && request.method === "GET") {
          storeInEdgeCache(edgeCache, cacheKey, sitemapRes, ctx);
        }
        return sitemapRes;
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      const finalRes = applyResponseHeaders(normalized, request);

      if (
        edgeCache &&
        cacheKey &&
        request.method === "GET" &&
        finalRes.status === 200 &&
        (finalRes.headers.get("cache-control") ?? "").startsWith("public,")
      ) {
        storeInEdgeCache(edgeCache, cacheKey, finalRes, ctx);
        const missHeaders = new Headers(finalRes.headers);
        missHeaders.set("X-Edge-Cache", "MISS");
        return new Response(finalRes.body, {
          status: finalRes.status,
          statusText: finalRes.statusText,
          headers: missHeaders,
        });
      }

      return finalRes;
    } catch (error) {
      console.error(error);
      return applyResponseHeaders(brandedErrorResponse(), request);
    }
  },
};
