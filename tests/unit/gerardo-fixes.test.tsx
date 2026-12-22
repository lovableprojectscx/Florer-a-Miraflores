import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { ProductDetailView } from "@/components/ProductDetailView";
import { generarSkusFaltantes } from "@/lib/producto-pricing";
import type { ProductoRow } from "@/types/database";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
  useNavigate: () => vi.fn(),
}));

const BASE_PRODUCT: ProductoRow = {
  id: "550e8400-e29b-41d4-a716-446655440055",
  slug: "ramo-oferta-test",
  sku: "FM-OFER-100",
  nombre: "Ramo Oferta Test",
  precio: 100,
  precio_oferta: 80,
  delivery_gratis: false,
  stock: null,
  variantes: null,
  descripcion: "Ramo de prueba",
  imagenes: ["https://floreriamiraflores.b-cdn.net/test.webp"],
  categoria_id: null,
  tags: [],
  activo: true,
  orden: 1,
  created_at: "2026-12-22T00:00:00Z",
};

describe("Auditoría de los 5 hallazgos — Sticky bar precio real + SKUs masivos", () => {
  afterEach(() => {
    cleanup();
  });

  it("la barra fija inferior muestra el precio de oferta (S/ 80.00) y el precio regular tachado (S/ 100.00)", () => {
    render(
      <ProductDetailView
        product={BASE_PRODUCT}
        relacionados={[]}
        categorias={[]}
        config={null}
        subcat={null}
        parentCat={null}
        tags={[]}
      />,
    );

    const stickyBar = screen.getByTestId("sticky-buy-bar");
    expect(within(stickyBar).getByText(/S\/ 80\.00/)).toBeInTheDocument();
    expect(within(stickyBar).getByText(/S\/ 100\.00/)).toBeInTheDocument();
  });

  it("la barra fija inferior actualiza el precio al cambiar a una variante más cara", () => {
    const prodConVariantes: ProductoRow = {
      ...BASE_PRODUCT,
      precio: 100,
      precio_oferta: null,
      variantes: [
        { id: "v1", nombre: "Estándar", precio: 100, sku: "FM-VAR-1", activo: true },
        { id: "v2", nombre: "Deluxe", precio: 145, sku: "FM-VAR-2", activo: true },
      ],
    };

    render(
      <ProductDetailView
        product={prodConVariantes}
        relacionados={[]}
        categorias={[]}
        config={null}
        subcat={null}
        parentCat={null}
        tags={[]}
      />,
    );

    const stickyBar = screen.getByTestId("sticky-buy-bar");
    expect(within(stickyBar).getByText(/S\/ 100\.00/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Deluxe/i }));
    expect(within(stickyBar).getByText(/S\/ 145\.00/)).toBeInTheDocument();
  });

  it("generarSkusFaltantes genera códigos únicos solo para productos sin SKU y nunca modifica los existentes", () => {
    const lista = [
      {
        id: "p1",
        nombre: "Ramo Existente",
        sku: "FM-EXIS-101",
        variantes: [{ id: "v1", nombre: "Grande", precio: 150, sku: "FM-GRAN-999", activo: true }],
      },
      ...Array.from({ length: 40 }, (_, i) => ({
        id: `sin-${i}`,
        nombre: "Ramo Tulipanes",
        sku: null,
        variantes: null,
      })),
    ];

    const asignaciones = generarSkusFaltantes(lista);
    expect(asignaciones).toHaveLength(40);
    expect(asignaciones.some((a) => a.id === "p1")).toBe(false);

    const skus = asignaciones.map((a) => a.sku);
    expect(new Set(skus).size).toBe(40);
    expect(skus).not.toContain("FM-EXIS-101");
    expect(skus).not.toContain("FM-GRAN-999");
    for (const s of skus) {
      expect(s).toMatch(/^FM-[A-Z0-9]{3,4}-\d{3,4}$/);
    }
  });
});
