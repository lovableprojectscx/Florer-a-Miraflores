import { describe, it, expect, vi } from "vitest";
import {
  applyCdnBase,
  imagenUrl,
  imagenSrcSet,
  revertirMiniatura,
  isSupabaseStorageUrl,
  onImageThumbError,
} from "@/lib/image-utils";
import type { SyntheticEvent } from "react";

describe("image-utils (Fase 06-B)", () => {
  const configuredOrigin = (
    (import.meta.env.VITE_CDN_IMAGE_BASE_URL as string | undefined)?.trim() ||
    "https://sdrkiomeesoctsxeidmu.supabase.co"
  ).replace(/\/+$/, "");
  const original =
    "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/productos/1779228953235-zv9s9dw0ul.webp";
  const expectedOrig = `${configuredOrigin}/storage/v1/object/public/productos/1779228953235-zv9s9dw0ul.webp`;
  const expected480 = `${configuredOrigin}/storage/v1/object/public/productos/thumbs/480/1779228953235-zv9s9dw0ul.webp`;
  const expected960 = `${configuredOrigin}/storage/v1/object/public/productos/thumbs/960/1779228953235-zv9s9dw0ul.webp`;

  describe("isSupabaseStorageUrl", () => {
    it("reconoce URLs de objetos públicos de Supabase", () => {
      expect(isSupabaseStorageUrl(original)).toBe(true);
      expect(isSupabaseStorageUrl(expected480)).toBe(true);
    });

    it("descarta assets locales o URLs externas", () => {
      expect(isSupabaseStorageUrl("/assets/hero-flowers.webp")).toBe(false);
      expect(isSupabaseStorageUrl("https://images.unsplash.com/photo-1")).toBe(false);
      expect(isSupabaseStorageUrl(null)).toBe(false);
      expect(isSupabaseStorageUrl("")).toBe(false);
    });
  });

  describe("imagenUrl", () => {
    it("genera URL de miniatura 480 y 960 correctamente", () => {
      expect(imagenUrl(original, 480)).toBe(expected480);
      expect(imagenUrl(original, 960)).toBe(expected960);
    });

    it("no duplica prefijo thumbs si la URL ya era una miniatura", () => {
      expect(imagenUrl(expected480, 960)).toBe(expected960);
      expect(imagenUrl(expected960, 480)).toBe(expected480);
    });

    it("retorna la URL intacta (o en CDN configurado) si no se solicita ancho", () => {
      expect(imagenUrl(original)).toBe(expectedOrig);
    });

    it("respeta assets locales y URLs externas sin modificarlas", () => {
      const local = "/assets/hero-flowers.webp";
      expect(imagenUrl(local, 480)).toBe(local);
      expect(imagenUrl(local, 960)).toBe(local);
    });

    it("maneja valores vacíos, nulos o indefinidos", () => {
      expect(imagenUrl(null, 480)).toBe("");
      expect(imagenUrl(undefined, 480)).toBe("");
      expect(imagenUrl("", 480)).toBe("");
    });
  });

  describe("imagenSrcSet", () => {
    it("genera string srcset con 480w y 960w para URLs de Supabase", () => {
      const srcset = imagenSrcSet(original);
      expect(srcset).toBe(`${expected480} 480w, ${expected960} 960w`);
    });

    it("soporta incluir el original como candidato grande (ej. 2560w o 1600w)", () => {
      const srcset = imagenSrcSet(original, { original: 2560 });
      expect(srcset).toBe(`${expected480} 480w, ${expected960} 960w, ${expectedOrig} 2560w`);

      const srcset1600 = imagenSrcSet(original, { original: 1600 });
      expect(srcset1600).toBe(`${expected480} 480w, ${expected960} 960w, ${expectedOrig} 1600w`);
    });

    it("soporta personalizar los anchos de miniaturas (ej. solo 960w + original 2560w para banner)", () => {
      const srcset = imagenSrcSet(original, { anchos: [960], original: 2560 });
      expect(srcset).toBe(`${expected960} 960w, ${expectedOrig} 2560w`);
    });

    it("retorna undefined para assets locales o no válidos", () => {
      expect(imagenSrcSet("/assets/hero-flowers.webp")).toBeUndefined();
      expect(imagenSrcSet(null)).toBeUndefined();
      expect(imagenSrcSet("")).toBeUndefined();
    });
  });

  describe("revertirMiniatura", () => {
    it("revierte URLs de thumbs/480 y thumbs/960 al original", () => {
      expect(revertirMiniatura(expected480)).toBe(expectedOrig);
      expect(revertirMiniatura(expected960)).toBe(expectedOrig);
    });

    it("retorna la URL intacta si no contenía prefijo thumbs", () => {
      expect(revertirMiniatura(original)).toBe(expectedOrig);
    });
  });

  describe("onImageThumbError (fallback)", () => {
    it("reemplaza src con originalUrl explícito y remueve srcset", () => {
      const img = {
        src: expected480,
        dataset: {} as Record<string, string>,
        removeAttribute: vi.fn(),
      } as unknown as HTMLImageElement;

      const event = {
        currentTarget: img,
      } as SyntheticEvent<HTMLImageElement>;

      onImageThumbError(event, original);

      expect(img.src).toBe(expectedOrig);
      expect(img.removeAttribute).toHaveBeenCalledWith("srcset");
      expect(img.dataset.fallbackTried).toBe("true");
    });

    it("revierte automáticamente si no se pasa originalUrl", () => {
      const img = {
        src: expected480,
        dataset: {} as Record<string, string>,
        removeAttribute: vi.fn(),
      } as unknown as HTMLImageElement;

      const event = {
        currentTarget: img,
      } as SyntheticEvent<HTMLImageElement>;

      onImageThumbError(event);

      expect(img.src).toBe(expectedOrig);
      expect(img.removeAttribute).toHaveBeenCalledWith("srcset");
      expect(img.dataset.fallbackTried).toBe("true");
    });

    it("evita bucles infinitos si se vuelve a disparar onError", () => {
      const img = {
        src: original,
        dataset: { fallbackTried: "true" } as Record<string, string>,
        removeAttribute: vi.fn(),
      } as unknown as HTMLImageElement;

      const event = {
        currentTarget: img,
      } as SyntheticEvent<HTMLImageElement>;

      onImageThumbError(event, original);

      // No debe hacer nada porque fallbackTried ya es "true"
      expect(img.removeAttribute).not.toHaveBeenCalled();
    });
  });

  describe("4K Banners & Bunny CDN hook (applyCdnBase)", () => {
    it("genera srcset 4K de 3840w para banners sin degradar el root", () => {
      const bannerRoot =
        "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/banners/banner-4k.webp";
      const expectedBannerRoot = `${configuredOrigin}/storage/v1/object/public/banners/banner-4k.webp`;
      const banner960 = `${configuredOrigin}/storage/v1/object/public/banners/thumbs/960/banner-4k.webp`;

      const srcset = imagenSrcSet(bannerRoot, { anchos: [960], original: 3840 });
      expect(srcset).toBe(`${banner960} 960w, ${expectedBannerRoot} 3840w`);
    });

    it("reescribe URL pública de Supabase al CDN Pull Zone cuando se provee cdnBase", () => {
      const cdn = "https://floreriamiraflores.b-cdn.net";
      expect(applyCdnBase(original, cdn)).toBe(
        "https://floreriamiraflores.b-cdn.net/storage/v1/object/public/productos/1779228953235-zv9s9dw0ul.webp",
      );
      expect(applyCdnBase(expected480, `${cdn}/`)).toBe(
        "https://floreriamiraflores.b-cdn.net/storage/v1/object/public/productos/thumbs/480/1779228953235-zv9s9dw0ul.webp",
      );
    });

    it("mantiene intactas URLs locales, externas o cuando cdnBase está vacío", () => {
      expect(applyCdnBase(original, "")).toBe(original);
      expect(applyCdnBase("/assets/hero-flowers.webp", "https://cdn.example.com")).toBe(
        "/assets/hero-flowers.webp",
      );
      expect(applyCdnBase("https://images.unsplash.com/photo-1", "https://cdn.example.com")).toBe(
        "https://images.unsplash.com/photo-1",
      );
    });
  });
});
