import { beforeEach, describe, expect, it } from "vitest";
import {
  mapProductosToCsvRows,
  PRODUCTOS_CON_IMAGENES_CSV_HEADERS,
  PRODUCTOS_CSV_HEADERS,
} from "@/lib/csv-export";
import { getStockDisponible, isProductoAgotado } from "@/lib/producto-pricing";
import { useCartStore } from "@/store/cart";
import type { ProductoRow } from "@/types/database";

const BASE_PROD: ProductoRow = {
  id: "550e8400-e29b-41d4-a716-446655440010",
  slug: "peluche-oso-tierno",
  sku: "FM-PEL-001",
  nombre: "Peluche Oso Tierno",
  precio: 89.9,
  precio_oferta: null,
  delivery_gratis: false,
  stock: 3,
  variantes: null,
  descripcion: "Peluche suave",
  imagenes: [
    "https://floreriamiraflores.b-cdn.net/oso-1.webp",
    "https://floreriamiraflores.b-cdn.net/oso-2.webp",
  ],
  categoria_id: "cat-1",
  tags: ["novedad"],
  activo: true,
  orden: 1,
  created_at: "2026-12-19T00:00:00Z",
};

describe("Control de stock y exportación CSV con/sin imágenes", () => {
  beforeEach(() => {
    useCartStore.getState().vaciarCarrito();
  });

  it("interpreta correctamente stock ilimitado (null), disponible (>=1) y agotado (0)", () => {
    expect(getStockDisponible({ stock: null })).toBeNull();
    expect(getStockDisponible({ stock: undefined })).toBeNull();
    expect(isProductoAgotado({ stock: null })).toBe(false);

    expect(getStockDisponible({ stock: 5 })).toBe(5);
    expect(isProductoAgotado({ stock: 5 })).toBe(false);

    expect(getStockDisponible({ stock: 0 })).toBe(0);
    expect(isProductoAgotado({ stock: 0 })).toBe(true);
  });

  it("respeta límites de stock en el carrito y bloquea agregar productos agotados", () => {
    const store = useCartStore.getState();

    // Producto agotado (stock = 0) no se agrega
    store.agregarItem({
      id: "p-agotado",
      nombre: "Chocolates Agotados",
      precio: 50,
      imagen: "/a.webp",
      stock: 0,
    });
    expect(useCartStore.getState().items).toHaveLength(0);

    // Producto con stock = 2 se limita a máximo 2
    store.agregarItem({
      id: "p-limitado",
      nombre: "Oso Peluche",
      precio: 80,
      imagen: "/b.webp",
      cantidad: 5,
      stock: 2,
    });
    expect(useCartStore.getState().items[0]?.cantidad).toBe(2);

    // Intentar subir cantidad sobre stock = 2 mantiene 2
    useCartStore.getState().actualizarCantidad("p-limitado", 10);
    expect(useCartStore.getState().items[0]?.cantidad).toBe(2);

    // Producto con stock ilimitado (null) permite cualquier cantidad
    store.agregarItem({
      id: "p-flores",
      nombre: "Ramo 24 Rosas",
      precio: 150,
      imagen: "/c.webp",
      cantidad: 7,
      stock: null,
    });
    expect(useCartStore.getState().items[1]?.cantidad).toBe(7);
  });

  it("exporta CSV sin imágenes y con URLs de imágenes manteniendo encabezados alineados", () => {
    const prodIlimitado: ProductoRow = { ...BASE_PROD, id: "p-2", stock: null, imagenes: [] };
    const prodAgotado: ProductoRow = { ...BASE_PROD, id: "p-3", stock: 0 };

    const rowsSinImg = mapProductosToCsvRows(
      [BASE_PROD, prodIlimitado, prodAgotado],
      { "cat-1": "Complementos" },
      { includeImages: false },
    );
    expect(rowsSinImg[0]).toHaveLength(PRODUCTOS_CSV_HEADERS.length);
    expect(rowsSinImg[0][0]).toBe("FM-PEL-001");
    expect(rowsSinImg[0][7]).toBe("3");
    expect(rowsSinImg[1][7]).toBe("Ilimitado");
    expect(rowsSinImg[2][7]).toBe("0 (Agotado)");

    const rowsConImg = mapProductosToCsvRows(
      [BASE_PROD, prodIlimitado],
      { "cat-1": "Complementos" },
      { includeImages: true },
    );
    expect(rowsConImg[0]).toHaveLength(PRODUCTOS_CON_IMAGENES_CSV_HEADERS.length);
    expect(rowsConImg[0][PRODUCTOS_CON_IMAGENES_CSV_HEADERS.length - 2]).toBe(
      "https://floreriamiraflores.b-cdn.net/oso-1.webp",
    );
    expect(rowsConImg[0][PRODUCTOS_CON_IMAGENES_CSV_HEADERS.length - 1]).toBe(
      "https://floreriamiraflores.b-cdn.net/oso-2.webp",
    );
    expect(rowsConImg[1][PRODUCTOS_CON_IMAGENES_CSV_HEADERS.length - 2]).toBe("");
  });
});
