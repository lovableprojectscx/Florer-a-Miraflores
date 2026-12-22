import { describe, expect, it, vi, afterEach } from "vitest";
import server, {
  applyResponseHeaders,
  isCacheablePublicRequest,
  resolveEdgeCacheControl,
} from "@/server";

describe("Cloudflare Workers Edge Cache y Cabeceras de Seguridad (src/server.ts)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asigna max-age=0, must-revalidate + s-maxage=300 para home/productos/categorías y s-maxage=180 para /catalogo", () => {
    expect(resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/"), 200)).toBe(
      "public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400",
    );
    expect(
      resolveEdgeCacheControl(
        new Request("https://floreriamiraflores.com/producto/miel-rosa"),
        200,
      ),
    ).toBe("public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400");
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/catalogo"), 200),
    ).toBe("public, max-age=0, must-revalidate, s-maxage=180, stale-while-revalidate=86400");
  });

  it("rechaza con 401 peticiones no autenticadas a POST /api/admin/purge-cache", async () => {
    const res = await server.fetch(
      new Request("https://floreriamiraflores.com/api/admin/purge-cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths: ["/"] }),
      }),
      {},
      {},
    );
    expect(res.status).toBe(401);
  });

  it("purga Edge Cache en POST /api/admin/purge-cache verificando admins.user_id e ignorando rutas cross-origin (//evil.com)", async () => {
    const deleteMock = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { default: { delete: deleteMock } });

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const urlStr =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "admin-uuid-123" }), { status: 200 });
      }
      if (urlStr.includes("/rest/v1/admins?select=user_id&user_id=eq.admin-uuid-123")) {
        return new Response(JSON.stringify([{ user_id: "admin-uuid-123" }]), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await server.fetch(
      new Request("https://floreriamiraflores.com/api/admin/purge-cache", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-admin-jwt",
        },
        body: JSON.stringify({
          paths: ["/producto/ramo-arcoiris", "//evil.com/pwn", "/\\bad"],
        }),
      }),
      {},
      {},
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; purged: number };
    expect(body.ok).toBe(true);
    const deletedUrls = deleteMock.mock.calls.map((c) => (c[0] as Request).url);
    expect(deletedUrls).toContain("https://floreriamiraflores.com/producto/ramo-arcoiris");
    expect(deletedUrls.some((u) => u.includes("evil.com"))).toBe(false);
  });

  it("nunca cachea /admin, /checkout, /confirmacion, cookies sb- o parámetros bypass", () => {
    const privateHeader = "private, no-cache, no-store, must-revalidate";
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/admin/productos"), 200),
    ).toBe(privateHeader);
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/checkout"), 200),
    ).toBe(privateHeader);
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com//checkout"), 200),
    ).toBe(privateHeader);
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/?fresh=1"), 200),
    ).toBe(privateHeader);
    expect(
      resolveEdgeCacheControl(
        new Request("https://floreriamiraflores.com/", {
          headers: { cookie: "sb-sdrkiomeesoctsxeidmu-auth-token=abc" },
        }),
        200,
      ),
    ).toBe(privateHeader);
    expect(isCacheablePublicRequest(new Request("https://floreriamiraflores.com/admin"))).toBe(
      false,
    );
  });

  it("inyecta cabeceras de seguridad CSP/HSTS y noindex en dominios .workers.dev y .vercel.app", () => {
    const prodRes = applyResponseHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://floreriamiraflores.com/"),
    );
    expect(prodRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(prodRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(prodRes.headers.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(prodRes.headers.get("Content-Security-Policy")).toContain(
      "floreriamiraflores.b-cdn.net",
    );
    expect(prodRes.headers.get("Content-Security-Policy")).toContain(
      "https://connect.facebook.net",
    );
    expect(prodRes.headers.get("Content-Security-Policy")).toContain("https://www.facebook.com");
    expect(prodRes.headers.get("X-Robots-Tag")).toBeNull();

    const previewRes = applyResponseHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://floreria-miraflores.jack.workers.dev/"),
    );
    expect(previewRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("redirige 301 desde www.floreriamiraflores.com preservando ruta y query", async () => {
    const res = await server.fetch(
      new Request("https://www.floreriamiraflores.com/catalogo?q=rosas"),
      {},
      {},
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("https://floreriamiraflores.com/catalogo?q=rosas");
  });

  it("sirve HIT desde Cloudflare caches.default para peticiones públicas cacheadas", async () => {
    const cachedHtml = new Response("<html>cached</html>", {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
      },
    });
    const matchMock = vi.fn().mockResolvedValue(cachedHtml);
    const putMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("caches", { default: { match: matchMock, put: putMock } });

    const res = await server.fetch(new Request("https://floreriamiraflores.com/"), {}, {});
    expect(matchMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Edge-Cache")).toBe("HIT");
    expect(await res.text()).toBe("<html>cached</html>");
  });

  it("nunca almacena respuestas HEAD en caches.default para evitar envenenar GET con body vacío", async () => {
    const matchMock = vi.fn().mockResolvedValue(undefined);
    const putMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("caches", { default: { match: matchMock, put: putMock } });

    const res = await server.fetch(
      new Request("https://floreriamiraflores.com/sitemap.xml", { method: "HEAD" }),
      {},
      {},
    );
    expect(res.status).toBe(200);
    expect(putMock).not.toHaveBeenCalled();
  });
});
