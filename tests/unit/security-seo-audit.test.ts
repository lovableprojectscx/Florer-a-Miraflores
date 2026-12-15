import { describe, expect, it, vi, beforeEach } from "vitest";
import type { UserResponse } from "@supabase/supabase-js";
import {
  escapeHtml,
  formatLimaDate,
  safeJsonLd,
  sanitizeCsvCell,
  truncateMetaDescription,
} from "@/lib/utils";
import { generateRecuerdoSchema } from "@/lib/recuerdos-utils";
import type { RecuerdoRow } from "@/types/database";

describe("Seguridad XSS, CSV, fechas Lima y SEO/OG helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("escapeHtml neutraliza payloads XSS comunes en plantillas HTML impresas", () => {
    const payload = `<img src=x onerror="alert('xss')">& 'admin'`;
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain("<img");
    expect(escaped).not.toContain("<");
    expect(escaped).not.toContain(">");
    expect(escaped).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp; &#39;admin&#39;",
    );
  });

  it("safeJsonLd escapa cierres </script> y entidades HTML", () => {
    const out = safeJsonLd({ titulo: "</script><script>alert(1)</script> & flores" });
    expect(out).not.toContain("</script>");
    expect(out).toContain("\\u003c/script\\u003e");
    expect(out).toContain("\\u0026");
  });

  it("sanitizeCsvCell protege contra CSV Formula Injection (=, +, -, @, tab, CR)", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
    expect(sanitizeCsvCell("+51999600482")).toBe(`"'+51999600482"`);
    expect(sanitizeCsvCell("-100")).toBe(`"'-100"`);
    expect(sanitizeCsvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(sanitizeCsvCell('María "Sofía"')).toBe(`"María ""Sofía"""`);
  });

  it("formatLimaDate formatea fecha determinística en zona horaria America/Lima", () => {
    // 2026-12-15T02:30:00Z = 2026-12-14 21:30 en Lima (UTC-5)
    expect(formatLimaDate("2026-12-15T02:30:00.000Z")).toBe("14/12/2026");
  });

  it("truncateMetaDescription recorta descripciones largas respetando palabras", () => {
    const longDesc =
      "Brilla con distinción y frescura en esta delicada base artesanal de acabado texturizado con rosas rojas dispuestas en altura y abundante follaje verde en Lima Metropolitana.";
    const short = truncateMetaDescription(longDesc, 158);
    expect(short.length).toBeLessThanOrEqual(158);
    expect(short.endsWith("…")).toBe(true);
  });

  it("generateRecuerdoSchema no apunta publisher.logo al 404 /brand/logo.png", () => {
    const recuerdo: RecuerdoRow = {
      id: "r1",
      titulo: "Entrega en Miraflores",
      slug: "entrega-miraflores",
      resumen: "Rosas rojas",
      contenido: null,
      imagen_portada_url: null,
      autor: null,
      categoria_relacionada_id: null,
      distrito_id: null,
      producto_id: null,
      fotos_galeria: [],
      destacado: true,
      orden: 1,
      publicado: true,
      fecha_publicacion: "2026-10-15T12:00:00Z",
      meta_title: null,
      meta_description: null,
      created_at: "2026-10-15T12:00:00Z",
      updated_at: "2026-10-15T12:00:00Z",
    };

    const schema = generateRecuerdoSchema({ recuerdo });
    expect(schema.publisher.logo.url).toBe(
      "https://floreriamiraflores.com/android-chrome-512x512.png",
    );
    expect(schema.image[0]).toBe("https://floreriamiraflores.com/android-chrome-512x512.png");
  });

  it("ensureAdminSession rechaza usuarios autenticados que no existen en public.admins", async () => {
    vi.resetModules();
    vi.doMock("@/lib/supabase", () => ({
      supabase: {
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: "user-normal", email: "cliente@correo.com" } },
            error: null,
          } as unknown as UserResponse),
          refreshSession: vi.fn(),
        },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      },
    }));

    const { ensureAdminSession } = await import("@/lib/admin-auth");
    const status = await ensureAdminSession();
    expect(status.ok).toBe(false);
    expect(status.error).toContain("administrador");
    vi.doUnmock("@/lib/supabase");
  });
});
