import type { ProductoRow, ProductoVariante } from "@/types/database";

export interface PrecioVigenteInfo {
  precioFinal: number;
  precioOriginal: number;
  tieneOferta: boolean;
  porcentajeDescuento: number;
  sku: string | null;
  varianteId: string | null;
  varianteNombre: string | null;
  deliveryGratis: boolean;
}

/**
 * Devuelve solo las variantes activas y válidas (con nombre y precio > 0) de un producto.
 */
export function getVariantesActivas(
  producto?: Pick<ProductoRow, "variantes"> | null,
): ProductoVariante[] {
  if (!Array.isArray(producto?.variantes)) return [];
  return producto.variantes.filter(
    (v): v is ProductoVariante =>
      Boolean(v) &&
      typeof v.id === "string" &&
      v.id.trim().length > 0 &&
      typeof v.nombre === "string" &&
      v.nombre.trim().length > 0 &&
      Number(v.precio) > 0 &&
      v.activo !== false,
  );
}

/**
 * Calcula el precio vigente (oferta o variante seleccionada), porcentaje OFF y SKU efectivo.
 */
export function getPrecioVigente(
  producto: Pick<ProductoRow, "precio" | "precio_oferta" | "sku" | "delivery_gratis" | "variantes">,
  varianteId?: string | null,
): PrecioVigenteInfo {
  const precioBase = Number(producto.precio) || 0;
  const skuBase = producto.sku?.trim() || null;
  const deliveryGratis = Boolean(producto.delivery_gratis);

  if (varianteId?.trim()) {
    const variante = getVariantesActivas(producto).find((v) => v.id === varianteId.trim());
    if (variante) {
      const precioVar = Number(variante.precio) || precioBase;
      return {
        precioFinal: precioVar,
        precioOriginal: precioVar,
        tieneOferta: false,
        porcentajeDescuento: 0,
        sku: variante.sku?.trim() || skuBase,
        varianteId: variante.id,
        varianteNombre: variante.nombre.trim(),
        deliveryGratis,
      };
    }
  }

  const oferta = producto.precio_oferta != null ? Number(producto.precio_oferta) : null;
  const tieneOferta =
    oferta !== null && Number.isFinite(oferta) && oferta > 0 && oferta < precioBase;
  const precioFinal = tieneOferta ? oferta! : precioBase;
  const porcentajeDescuento =
    tieneOferta && precioBase > 0 ? Math.round(((precioBase - precioFinal) / precioBase) * 100) : 0;

  return {
    precioFinal,
    precioOriginal: precioBase,
    tieneOferta,
    porcentajeDescuento,
    sku: skuBase,
    varianteId: null,
    varianteNombre: null,
    deliveryGratis,
  };
}

export interface DeliveryEfectivoResult {
  deliveryFinal: number;
  esGratis: boolean;
  motivo: "producto" | "umbral" | null;
  faltanteParaGratis: number | null;
}

/**
 * Calcula el costo efectivo de delivery considerando:
 * 1. Algún producto del carrito con `deliveryGratis = true`.
 * 2. Umbral global `config.delivery_gratis_desde` superado por el subtotal.
 */
export function calcularDeliveryEfectivo(params: {
  subtotal: number;
  deliveryDistrito: number | null;
  items: Array<{ deliveryGratis?: boolean }>;
  deliveryGratisDesde?: number | null;
}): DeliveryEfectivoResult {
  const { subtotal, deliveryDistrito, items, deliveryGratisDesde } = params;
  const base = deliveryDistrito ?? 0;
  const umbral =
    deliveryGratisDesde != null &&
    Number.isFinite(Number(deliveryGratisDesde)) &&
    Number(deliveryGratisDesde) > 0
      ? Number(deliveryGratisDesde)
      : null;

  if (items.some((i) => i.deliveryGratis === true)) {
    return { deliveryFinal: 0, esGratis: true, motivo: "producto", faltanteParaGratis: 0 };
  }

  if (umbral !== null && subtotal >= umbral) {
    return { deliveryFinal: 0, esGratis: true, motivo: "umbral", faltanteParaGratis: 0 };
  }

  return {
    deliveryFinal: base,
    esGratis: false,
    motivo: null,
    faltanteParaGratis:
      umbral !== null ? Math.max(0, Number((umbral - subtotal).toFixed(2))) : null,
  };
}

/**
 * Devuelve el stock numérico disponible si el producto maneja inventario limitado,
 * o `null` si el producto tiene stock ilimitado (bajo pedido, por defecto para flores).
 */
export function getStockDisponible(producto?: Pick<ProductoRow, "stock"> | null): number | null {
  if (producto?.stock === null || producto?.stock === undefined) return null;
  const n = Number(producto.stock);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

/**
 * Indica si un producto con inventario limitado llegó a 0 unidades (Agotado / Sold out).
 */
export function isProductoAgotado(producto?: Pick<ProductoRow, "stock"> | null): boolean {
  const stock = getStockDisponible(producto);
  return stock !== null && stock <= 0;
}

/**
 * Genera un código SKU sugerido en formato FM-XXX-NNN a partir del nombre del producto.
 */
export function generarSkuSugerido(nombre: string): string {
  const prefix = (nombre || "PRD")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, "X");
  const suffix = String(Math.floor(100 + Math.random() * 900));
  return `FM-${prefix}-${suffix}`;
}

export interface SkuAsignacion {
  id: string;
  nombre: string;
  sku: string;
}

/**
 * Genera SKUs únicos en lote ÚNICAMENTE para los productos que no tienen `sku` asignado,
 * respetando todos los SKUs existentes (tanto de productos como de variantes) y evitando colisiones.
 */
export function generarSkusFaltantes(
  productos: ReadonlyArray<Pick<ProductoRow, "id" | "nombre" | "sku" | "variantes">>,
): SkuAsignacion[] {
  const usados = new Set<string>();
  for (const p of productos) {
    const skuNorm = p.sku?.trim().toUpperCase();
    if (skuNorm) usados.add(skuNorm);
    if (Array.isArray(p.variantes)) {
      for (const v of p.variantes) {
        const varSku = v?.sku?.trim().toUpperCase();
        if (varSku) usados.add(varSku);
      }
    }
  }

  const asignaciones: SkuAsignacion[] = [];
  for (const p of productos) {
    if (p.sku && p.sku.trim().length > 0) continue;

    let candidate = "";
    for (let attempt = 0; attempt < 30; attempt++) {
      const generated = generarSkuSugerido(p.nombre);
      if (!usados.has(generated)) {
        candidate = generated;
        break;
      }
    }
    if (!candidate) {
      const prefix = (p.nombre || "PRD")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase()
        .slice(0, 4)
        .padEnd(3, "X");
      let seq = 1000;
      while (usados.has(`FM-${prefix}-${seq}`)) seq++;
      candidate = `FM-${prefix}-${seq}`;
    }

    usados.add(candidate);
    asignaciones.push({ id: p.id, nombre: p.nombre, sku: candidate });
  }

  return asignaciones;
}
