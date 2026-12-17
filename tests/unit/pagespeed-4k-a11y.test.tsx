import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BannerRow, CategoriaRow, ColeccionConCategoria, ProductoRow } from "@/types/database";

afterEach(() => {
  cleanup();
});

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({
    children,
    className,
    to,
    params,
    activeProps: _activeProps,
    ...rest
  }: {
    children: React.ReactNode;
    className?: string;
    to: string;
    params?: Record<string, string>;
    activeProps?: unknown;
    [key: string]: unknown;
  }) => {
    void _activeProps;
    let href = to;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        href = href.replace(`$${k}`, v);
      }
    }
    return (
      <a href={href} className={className} {...rest}>
        {children}
      </a>
    );
  },
}));

import { Hero } from "@/components/Hero";
import { Header } from "@/components/Header";
import { CategoryShowcase } from "@/components/CategoryShowcase";
import { Novedades } from "@/components/Novedades";
import { calcularDimensionesWebP } from "@/lib/image-optimizer";

const mockBanners: BannerRow[] = [
  {
    id: "b1",
    imagen_url:
      "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/banners/banner-1.webp",
    imagen_mobile_url:
      "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/banners/banner-1-mob.webp",
    titulo: "Banner Principal 4K",
    subtexto: null,
    cta_texto: "Ver catálogo",
    cta_link: "/catalogo",
    orden: 1,
    activo: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "b2",
    imagen_url:
      "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/banners/banner-2.webp",
    imagen_mobile_url: null,
    titulo: "Banner Secundario 4K",
    subtexto: null,
    cta_texto: null,
    cta_link: null,
    orden: 2,
    activo: true,
    created_at: new Date().toISOString(),
  },
];

const mockColecciones: ColeccionConCategoria[] = [
  {
    id: "c1",
    categoria_id: "cat-1",
    imagen_custom_url: null,
    orden: 1,
    activo: true,
    categoria: {
      id: "cat-1",
      nombre: "Amor y Aniversario",
      slug: "amor-aniversario",
      imagen_url:
        "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/categorias/amor.webp",
      parent_id: null,
    },
  },
  {
    id: "c2",
    categoria_id: "cat-2",
    imagen_custom_url: null,
    orden: 2,
    activo: true,
    categoria: {
      id: "cat-2",
      nombre: "Cumpleaños",
      slug: "cumpleanos",
      imagen_url:
        "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/categorias/cumple.webp",
      parent_id: null,
    },
  },
];

const mockProducto: ProductoRow = {
  id: "prod-1",
  nombre: "Ramo 24 Rosas Rojas",
  precio: 180,
  descripcion: null,
  imagenes: [
    "https://sdrkiomeesoctsxeidmu.supabase.co/storage/v1/object/public/productos/rosas.webp",
  ],
  categoria_id: "cat-1",
  tags: ["novedad"],
  activo: true,
  orden: 1,
  created_at: new Date().toISOString(),
};

describe("SDD PageSpeed, Banners 4K y Accesibilidad", () => {
  it("Hero sirve banners 4K (3840w) en desktop sin degradar a 960w y prioriza solo el primer banner como LCP", () => {
    const { container } = render(<Hero banners={mockBanners} />);

    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(2);

    expect(imgs[0].getAttribute("loading")).toBe("eager");
    expect(imgs[0].getAttribute("fetchpriority")).toBe("high");
    expect(imgs[0].getAttribute("srcset")).toContain("3840w");

    expect(imgs[1].getAttribute("loading")).toBe("lazy");
    expect(imgs[1].getAttribute("fetchpriority")).toBe("low");
    expect(imgs[1].getAttribute("srcset")).toContain("3840w");

    const desktopSources = container.querySelectorAll('source[media="(min-width: 768px)"]');
    expect(desktopSources).toHaveLength(2);
    expect(desktopSources[0].getAttribute("srcset")).not.toContain("/thumbs/");
    expect(desktopSources[1].getAttribute("srcset")).not.toContain("/thumbs/");

    const mobileSources = container.querySelectorAll('source[media="(max-width: 767px)"]');
    expect(mobileSources).toHaveLength(1);
    expect(mobileSources[0].getAttribute("srcset")).toContain("banner-1-mob.webp");
  });

  it("CategoryShowcase usa loading='lazy' y sirve alta resolución (960w/2048w + desktop root, nunca thumbs/480) en todas las colecciones", () => {
    const { container } = render(<CategoryShowcase colecciones={mockColecciones} />);
    const imgs = container.querySelectorAll("img");
    const desktopSources = container.querySelectorAll('source[media="(min-width: 1024px)"]');

    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(desktopSources.length).toBeGreaterThanOrEqual(2);

    imgs.forEach((img) => {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("fetchpriority")).toBe("low");
      expect(img.getAttribute("src")).toContain("/thumbs/960/");
      expect(img.getAttribute("srcset")).toContain("960w");
      expect(img.getAttribute("srcset")).toContain("2048w");
      expect(img.getAttribute("srcset")).not.toContain("thumbs/480");
    });

    desktopSources.forEach((srcEl) => {
      expect(srcEl.getAttribute("srcset")).not.toContain("/thumbs/");
    });
  });

  it("calcularDimensionesWebP preserva ancho mínimo de miniaturas en imágenes verticales", () => {
    // Vertical 1493x2000: con limitByWidthOnly=true no baja a 358px, mantiene width exacto 480 / 960
    expect(calcularDimensionesWebP(1493, 2000, 480, true)).toEqual({ width: 480, height: 643 });
    expect(calcularDimensionesWebP(1493, 2000, 960, true)).toEqual({ width: 960, height: 1286 });
    // Con limitByWidthOnly=false (raíz), respeta tope máximo en el lado mayor
    expect(calcularDimensionesWebP(2986, 4000, 2048, false)).toEqual({
      width: 1529,
      height: 2048,
    });
  });

  it("Novedades asigna aria-label único a cada botón 'Ver más productos' según la etiqueta", () => {
    render(
      <Novedades
        tagSecciones={[
          {
            tag: {
              id: "t1",
              clave: "novedad",
              nombre: "Lanzamientos especiales",
              descripcion: null,
              color_badge: "#C4848A",
              orden: 1,
              activo: true,
              mostrar_en_home: true,
            },
            productos: [mockProducto],
          },
          {
            tag: {
              id: "t2",
              clave: "mas_vendido",
              nombre: "Más solicitados",
              descripcion: null,
              color_badge: "#C4848A",
              orden: 2,
              activo: true,
              mostrar_en_home: true,
            },
            productos: [{ ...mockProducto, id: "prod-2", nombre: "Tulipanes" }],
          },
        ]}
      />,
    );

    const link1 = screen.getByRole("link", {
      name: "Ver más productos de Lanzamientos especiales",
    });
    const link2 = screen.getByRole("link", {
      name: "Ver más productos de Más solicitados",
    });

    expect(link1).toHaveAttribute("href", "/tag/novedad");
    expect(link1).toHaveTextContent("Ver más productos");
    expect(link2).toHaveAttribute("href", "/tag/mas_vendido");
    expect(link2).toHaveTextContent("Ver más productos");
  });

  it("Header oculta de la barra PC categorías con mostrar_en_menu=false manteniendolas accesibles en móvil", () => {
    const cats: CategoriaRow[] = [
      {
        id: "p1",
        nombre: "Ramos",
        slug: "ramos",
        imagen_url: null,
        parent_id: null,
        orden: 1,
        activo: true,
        mostrar_en_menu: true,
      },
      {
        id: "p2",
        nombre: "Condolencias",
        slug: "defuncion",
        imagen_url: null,
        parent_id: null,
        orden: 2,
        activo: true,
        mostrar_en_menu: false,
      },
      {
        id: "p3",
        nombre: "Navidad",
        slug: "navidad",
        imagen_url: null,
        parent_id: null,
        orden: 3,
        activo: true,
      },
    ];

    const { container } = render(<Header categorias={cats} />);

    // Tira desktop: muestra Ramos (true) y Navidad (undefined -> true), oculta Condolencias (false)
    const desktopNav = container.querySelector("header nav");
    expect(desktopNav).toBeTruthy();
    expect(desktopNav?.textContent).toContain("Ramos");
    expect(desktopNav?.textContent).toContain("Navidad");
    expect(desktopNav?.textContent).not.toContain("Condolencias");

    // Abrir drawer móvil: Condolencias sigue accesible ordenadamente en móvil
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(screen.getByText("Condolencias")).toBeInTheDocument();
  });
});
