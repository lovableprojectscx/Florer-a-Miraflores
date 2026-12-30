import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Hero } from "@/components/Hero";
import type { BannerRow } from "@/types/database";

afterEach(() => {
  cleanup();
});

const mixedBanners: BannerRow[] = [
  {
    id: "ban-1",
    imagen_url: "https://example.com/banner-1-desktop.webp",
    imagen_mobile_url: "https://example.com/banner-1-mobile.webp",
    titulo: null,
    subtexto: null,
    cta_texto: null,
    cta_link: null,
    orden: 1,
    activo: true,
    created_at: "2026-12-30T00:00:00Z",
  },
  {
    id: "ban-2",
    imagen_url: "https://example.com/banner-2-desktop.webp",
    imagen_mobile_url: null,
    titulo: null,
    subtexto: null,
    cta_texto: null,
    cta_link: null,
    orden: 2,
    activo: true,
    created_at: "2026-12-30T00:00:00Z",
  },
];

describe("Hero — Altura dinámica en móvil con banners mixtos (4:5 y 8:3)", () => {
  it("adapta el contenedor al aspect-ratio del banner activo y evita hueco blanco en slides sin imagen móvil", () => {
    render(<Hero banners={mixedBanners} />);

    const viewport = screen.getByTestId("hero-viewport");
    const track = screen.getByTestId("hero-track");

    // El track es absoluto para que ningún slide inactivo fuerce altura extra en el contenedor
    expect(track.className).toContain("absolute");
    expect(track.className).toContain("inset-0");

    // Banner 1 tiene imagen_mobile_url -> contenedor usa 4:5 en móvil y 8:3 en desktop
    expect(viewport.className).toContain("aspect-[4/5]");
    expect(viewport.className).toContain("md:aspect-[2560/960]");

    // Al pasar al Banner 2 (solo desktop 8:3), el contenedor cambia a aspect-[2560/960] sin espacio vacío
    fireEvent.click(screen.getByRole("button", { name: "Ir al banner 2" }));
    expect(viewport.className).toContain("aspect-[2560/960]");
    expect(viewport.className).not.toContain("aspect-[4/5]");

    // Al volver al Banner 1, recupera aspect-[4/5]
    fireEvent.click(screen.getByRole("button", { name: "Ir al banner 1" }));
    expect(viewport.className).toContain("aspect-[4/5]");
  });
});
