import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  calcularDeliveryEfectivo,
  generarSkuSugerido,
  getPrecioVigente,
  getVariantesActivas,
} from "@/lib/producto-pricing";
import { useCartStore } from "@/store/cart";
import type { ProductoRow } from "@/types/database";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/queries", () => ({
  getAllTags: vi.fn().mockResolvedValue([]),
}));

import { ProductDetailView } from "@/components/ProductDetailView";

const PROD_BASE: ProductoRow = {
  id: "prod-1",
  slug: "ramo-rosas",
  sku: "FM-ROSA-100",
  nombre: "Ramo de Rosas Rojas",
  precio: 200,
  precio_oferta: 160,
  delivery_gratis: true,
  variantes: [
    { id: "std", nombre: "Estándar (12 rosas)", precio: 160, sku: "FM-ROSA-12", activo: true },
    { id: "dlx", nombre: "Deluxe (24 rosas)", precio: 260, sku: "FM-ROSA-24", activo: true },
    { id: "off", nombre: "Agotada", precio: 99, sku: "FM-OFF", activo: false },
  ],
  descripcion: "Rosas frescas",
  imagenes: ["https://example.com/rosa.webp"],
  categoria_id: null,
  tags: [],
  activo: true,
  orden: 1,
  created_at: "2026-12-18T00:00:00Z",
};

describe("Fase 3 — Pricing, SKU, Ofertas, Delivery Gratis y Variantes", () => {
  it("calcula precio oferta y porcentaje OFF cuando precio_oferta < precio", () => {
    const info = getPrecioVigente({ ...PROD_BASE, variantes: null });
    expect(info.tieneOferta).toBe(true);
    expect(info.precioFinal).toBe(160);
    expect(info.precioOriginal).toBe(200);
    expect(info.porcentajeDescuento).toBe(20);
    expect(info.sku).toBe("FM-ROSA-100");
    expect(info.deliveryGratis).toBe(true);
  });

  it("filtra variantes inactivas y resuelve precio/SKU de la variante seleccionada", () => {
    const activas = getVariantesActivas(PROD_BASE);
    expect(activas).toHaveLength(2);

    const dlx = getPrecioVigente(PROD_BASE, "dlx");
    expect(dlx.precioFinal).toBe(260);
    expect(dlx.sku).toBe("FM-ROSA-24");
    expect(dlx.varianteNombre).toBe("Deluxe (24 rosas)");
  });

  it("calcula delivery gratis por producto o por umbral mínimo global", () => {
    const porProducto = calcularDeliveryEfectivo({
      subtotal: 90,
      deliveryDistrito: 15,
      items: [{ deliveryGratis: true }],
      deliveryGratisDesde: 250,
    });
    expect(porProducto.esGratis).toBe(true);
    expect(porProducto.deliveryFinal).toBe(0);
    expect(porProducto.motivo).toBe("producto");

    const porUmbral = calcularDeliveryEfectivo({
      subtotal: 250,
      deliveryDistrito: 18,
      items: [{ deliveryGratis: false }],
      deliveryGratisDesde: 200,
    });
    expect(porUmbral.esGratis).toBe(true);
    expect(porUmbral.deliveryFinal).toBe(0);
    expect(porUmbral.motivo).toBe("umbral");

    const normal = calcularDeliveryEfectivo({
      subtotal: 120,
      deliveryDistrito: 15,
      items: [{ deliveryGratis: false }],
      deliveryGratisDesde: 200,
    });
    expect(normal.esGratis).toBe(false);
    expect(normal.deliveryFinal).toBe(15);
    expect(normal.faltanteParaGratis).toBe(80);
  });

  it("genera SKU sugerido en formato FM-XXXX-NNN", () => {
    expect(generarSkuSugerido("Ramo Primaveral")).toMatch(/^FM-RAMO-\d{3}$/);
  });

  it("ProductDetailView muestra SKU, Envío gratis y actualiza precio/SKU al cambiar de variante", () => {
    render(
      <ProductDetailView product={PROD_BASE} categorias={[]} config={null} relacionados={[]} />,
    );

    expect(screen.getByText(/SKU: FM-ROSA-12/i)).toBeInTheDocument();
    expect(screen.getByText(/Envío gratis/i)).toBeInTheDocument();
    expect(screen.getByText(/S\/\. 160\.00/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Deluxe \(24 rosas\)/i }));

    expect(screen.getByText(/SKU: FM-ROSA-24/i)).toBeInTheDocument();
    expect(screen.getByText(/S\/\. 260\.00/)).toBeInTheDocument();
  });

  it("el carrito separa, actualiza y elimina variantes distintas del mismo producto sin cruzarse", () => {
    const store = useCartStore.getState();
    store.vaciarCarrito();

    store.agregarItem({
      id: "prod-1",
      nombre: "Ramo (Estándar)",
      precio: 160,
      imagen: "",
      sku: "FM-ROSA-12",
      varianteId: "std",
      varianteNombre: "Estándar",
    });
    store.agregarItem({
      id: "prod-1",
      nombre: "Ramo (Deluxe)",
      precio: 260,
      imagen: "",
      sku: "FM-ROSA-24",
      varianteId: "dlx",
      varianteNombre: "Deluxe",
    });

    expect(useCartStore.getState().items).toHaveLength(2);
    expect(useCartStore.getState().total()).toBe(420);

    // Actualizar solo la variante Deluxe
    useCartStore.getState().actualizarCantidad("prod-1", 3, "dlx");
    const itemsAfterUpdate = useCartStore.getState().items;
    expect(itemsAfterUpdate.find((i) => i.varianteId === "std")?.cantidad).toBe(1);
    expect(itemsAfterUpdate.find((i) => i.varianteId === "dlx")?.cantidad).toBe(3);

    // Eliminar solo la variante Estándar
    useCartStore.getState().quitarItem("prod-1", "std");
    const itemsAfterRemove = useCartStore.getState().items;
    expect(itemsAfterRemove).toHaveLength(1);
    expect(itemsAfterRemove[0].varianteId).toBe("dlx");
  });
});
