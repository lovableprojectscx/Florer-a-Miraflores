import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SyntheticEvent } from "react";
import { onImageThumbError } from "@/lib/image-utils";
import { generateRecuerdoSchema } from "@/lib/recuerdos-utils";
import type { RecuerdoRow } from "@/types/database";

const SUPA_ORIG =
  "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/productos/prod_01.webp";
const CDN_BASE = "https://floreriamiraflores.b-cdn.net";

describe("Certificación Anti-Egress y Bunny CDN", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_CDN_IMAGE_BASE_URL", CDN_BASE);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("onImageThumbError reescribe originalUrl al CDN Pull Zone para nunca caer a supabase.co directo", () => {
    const img = {
      src: `${CDN_BASE}/storage/v1/object/public/productos/thumbs/480/prod_01.webp`,
      dataset: {} as Record<string, string>,
      removeAttribute: vi.fn(),
      setAttribute: vi.fn(),
    } as unknown as HTMLImageElement;

    const event = { currentTarget: img } as SyntheticEvent<HTMLImageElement>;
    onImageThumbError(event, SUPA_ORIG);

    expect(img.src).toBe(`${CDN_BASE}/storage/v1/object/public/productos/prod_01.webp`);
    expect(img.src).not.toContain("supabase.co");
  });

  it("generateRecuerdoSchema usa URL de miniatura 960 en Bunny CDN para JSON-LD", () => {
    const recuerdo = {
      id: "rec-1",
      titulo: "Entrega en Miraflores",
      slug: "entrega-miraflores",
      resumen: "Ramo entregado hoy",
      contenido: "",
      imagen_portada_url: SUPA_ORIG,
      publicado: true,
      fecha_publicacion: "2026-12-15T12:00:00Z",
      created_at: "2026-12-15T12:00:00Z",
      updated_at: "2026-12-15T12:00:00Z",
    } as RecuerdoRow;

    const schema = generateRecuerdoSchema({ recuerdo });
    expect(schema.image).toEqual([
      `${CDN_BASE}/storage/v1/object/public/productos/thumbs/960/prod_01.webp`,
    ]);
  });

  it("ningún archivo crítico (JSON-LD, rutas públicas y admin) renderiza imágenes directas sin imagenUrl", () => {
    const root = process.cwd();
    const checks: Array<{ file: string; forbidden: RegExp[] }> = [
      {
        file: "src/routes/producto.$id.tsx",
        forbidden: [
          /image:\s*product\.imagenes\s*&&\s*product\.imagenes\.length\s*>\s*0\s*\?\s*product\.imagenes\s*:/,
        ],
      },
      {
        file: "src/routes/categoria.$slug.tsx",
        forbidden: [/src=\{sub\.imagen_url\}/],
      },
      {
        file: "src/routes/recuerdos.$slug.tsx",
        forbidden: [/src=\{productoRelacionado\.imagenes\[0\]\}/],
      },
      {
        file: "src/components/ResenaCard.tsx",
        forbidden: [/src=\{testimonio\.imagen_url\}/],
      },
      {
        file: "src/routes/admin/productos.tsx",
        forbidden: [/src=\{producto\.imagenes\[0\]\}/, /src=\{url\}/],
      },
      {
        file: "src/routes/admin/banners.tsx",
        forbidden: [
          /src=\{ban\.imagen_url\}/,
          /src=\{form\.imagen_url\}/,
          /src=\{form\.imagen_mobile_url\}/,
        ],
      },
      {
        file: "src/routes/admin/categorias.tsx",
        forbidden: [/src=\{cat\.imagen_url\}/, /src=\{form\.imagen_url\}/],
      },
      {
        file: "src/routes/admin/popup.tsx",
        forbidden: [/src=\{form\.imagen_url\}/],
      },
      {
        file: "src/routes/admin/testimonios.tsx",
        forbidden: [/src=\{item\.imagen_url\}/, /src=\{form\.imagen_url\}/],
      },
      {
        file: "src/routes/admin/recuerdos.tsx",
        forbidden: [/src=\{rec\.imagen_portada_url\}/, /src=\{form\.imagen_portada_url\}/],
      },
      {
        file: "src/routes/admin/pedidos.tsx",
        forbidden: [/src=\{p\.imagen\}/],
      },
    ];

    for (const { file, forbidden } of checks) {
      const content = readFileSync(resolve(root, file), "utf-8");
      for (const regex of forbidden) {
        expect(content, `${file} contiene bypass de CDN: ${regex}`).not.toMatch(regex);
      }
    }
  });
});
