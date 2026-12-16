import { describe, expect, it } from "vitest";
import { applyResponseHeaders, resolveEdgeCacheControl } from "@/server";

describe("Cloudflare Workers Edge Cache y Cabeceras de Seguridad (src/server.ts)", () => {
  it("asigna s-maxage=300 para home/productos/categorías y s-maxage=180 para /catalogo", () => {
    expect(resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/"), 200)).toBe(
      "public, s-maxage=300, stale-while-revalidate=86400",
    );
    expect(
      resolveEdgeCacheControl(
        new Request("https://floreriamiraflores.com/producto/miel-rosa"),
        200,
      ),
    ).toBe("public, s-maxage=300, stale-while-revalidate=86400");
    expect(
      resolveEdgeCacheControl(new Request("https://floreriamiraflores.com/catalogo"), 200),
    ).toBe("public, s-maxage=180, stale-while-revalidate=86400");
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
    expect(prodRes.headers.get("X-Robots-Tag")).toBeNull();

    const previewRes = applyResponseHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://floreria-miraflores.jack.workers.dev/"),
    );
    expect(previewRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
});
