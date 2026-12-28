import { sanitizeCsvCell } from "@/lib/utils";
import type {
  CategoriaRow,
  CuponRow,
  DistritoRow,
  PedidoRow,
  ProductoRow,
  SuscriptorRow,
  TestimonioRow,
} from "@/types/database";

export interface ReclamacionExportRow {
  numero: number;
  fecha: string;
  nombre: string;
  documento: string;
  domicilio?: string | null;
  email: string;
  telefono: string;
  tutor?: string | null;
  tipo: string;
  monto?: number | null;
  descripcion?: string | null;
  motivo: string;
  detalle: string;
  pedido: string;
}

/**
 * Devuelve fecha actual en formato YYYY-MM-DD según zona horaria de Lima (Perú).
 */
export function getLimaDateStamp(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(date);
}

/**
 * Construye contenido CSV compatible con Excel en español (UTF-8 con BOM y CRLF),
 * protegiendo cada celda contra inyección de fórmulas mediante `sanitizeCsvCell`.
 */
export function buildCsvContent(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) return sanitizeCsvCell("");
        if (typeof cell === "boolean") return sanitizeCsvCell(cell ? "Sí" : "No");
        return sanitizeCsvCell(String(cell));
      })
      .join(","),
  );
  return "\uFEFF" + [headerLine, ...bodyLines].join("\r\n");
}

/**
 * Descarga un archivo CSV en el navegador. Devuelve `false` si no hay filas para exportar.
 */
export function downloadCsv(
  baseName: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): boolean {
  if (rows.length === 0) return false;
  const csvContent = buildCsvContent(headers, rows);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${baseName}_${getLimaDateStamp()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

function formatMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "";
  return Number(n).toFixed(2);
}

function formatDateLima(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ─── Mappers por módulo del panel Admin ───────────────────────────────────────

export const PEDIDOS_CSV_HEADERS = [
  "Número",
  "Fecha registro",
  "Estado",
  "Cliente",
  "Teléfono",
  "Correo",
  "Destinatario",
  "Envío anónimo",
  "Distrito",
  "Dirección",
  "Referencia",
  "Fecha entrega",
  "Horario",
  "Productos (con SKU)",
  "Subtotal (S/)",
  "Cupón",
  "Descuento (S/)",
  "Delivery (S/)",
  "Total (S/)",
  "Medio de pago",
  "Estado pago",
  "Autorización Izipay",
  "Vía de llegada",
  "Campaña UTM",
  "Notas / Dedicatoria",
] as const;

export function mapPedidosToCsvRows(
  pedidos: readonly PedidoRow[],
  distritoNombrePorId: Record<string, string> = {},
): string[][] {
  return pedidos.map((p) => {
    const items = Array.isArray(p.productos) ? p.productos : [];
    const resumenProductos = items
      .map(
        (item) =>
          `${item.cantidad}x ${item.nombre}${item.sku ? ` [${item.sku}]` : ""} (S/ ${formatMoney(item.precio)})`,
      )
      .join(" | ");
    return [
      p.numero ?? p.id,
      formatDateLima(p.created_at),
      p.estado,
      p.nombre_cliente ?? "",
      p.telefono ?? "",
      p.email ?? "",
      p.nombre_destinatario ?? "",
      p.es_anonimo ? "Sí" : "No",
      (p.distrito_id && distritoNombrePorId[p.distrito_id]) || p.distrito_id || "",
      p.direccion ?? "",
      p.referencia ?? "",
      p.fecha_entrega ?? "",
      p.hora_entrega ?? "",
      resumenProductos,
      formatMoney(p.subtotal),
      p.cupon_codigo ?? "",
      formatMoney(p.descuento ?? 0),
      p.delivery != null && Number(p.delivery) === 0 ? "0.00 (GRATIS)" : formatMoney(p.delivery),
      formatMoney(p.total),
      p.pago_metodo ?? (p.estado === "pagado" ? "Izipay (Tarjeta)" : ""),
      p.pago_estado_detalle ??
        (p.estado === "pagado" ? "PAID" : p.estado === "cancelado" ? "CANCELADO" : "PENDIENTE"),
      p.pago_autorizacion ?? p.izi_transaction_id ?? "",
      p.canal_origen ?? "Web directa",
      [p.utm_source, p.utm_medium, p.utm_campaign].filter(Boolean).join(" / "),
      p.notas ?? "",
    ];
  });
}

export const PRODUCTOS_CSV_HEADERS = [
  "SKU",
  "Nombre",
  "Slug",
  "Categoría",
  "Precio regular (S/)",
  "Precio oferta (S/)",
  "Delivery gratis",
  "Stock",
  "Variantes",
  "Tags",
  "Activo",
  "Orden",
] as const;

export const PRODUCTOS_CON_IMAGENES_CSV_HEADERS = [
  ...PRODUCTOS_CSV_HEADERS,
  "Imagen principal (URL)",
  "Imágenes adicionales (URLs)",
] as const;

export function mapProductosToCsvRows(
  productos: readonly ProductoRow[],
  categoriaNombrePorId: Record<string, string> = {},
  options?: { includeImages?: boolean },
): string[][] {
  const includeImages = options?.includeImages === true;
  return productos.map((p) => {
    const variantesStr = Array.isArray(p.variantes)
      ? p.variantes
          .map(
            (v) =>
              `${v.nombre}: S/ ${formatMoney(v.precio)}${v.sku ? ` [${v.sku}]` : ""}${v.activo === false ? " (inactiva)" : ""}`,
          )
          .join(" | ")
      : "";
    const stockStr =
      p.stock === null || p.stock === undefined
        ? "Ilimitado"
        : p.stock <= 0
          ? "0 (Agotado)"
          : String(p.stock);
    const baseRow = [
      p.sku ?? "",
      p.nombre,
      p.slug ?? "",
      (p.categoria_id && categoriaNombrePorId[p.categoria_id]) || "",
      formatMoney(p.precio),
      p.precio_oferta != null ? formatMoney(p.precio_oferta) : "",
      p.delivery_gratis ? "Sí" : "No",
      stockStr,
      variantesStr,
      Array.isArray(p.tags) ? p.tags.join(", ") : "",
      p.activo ? "Sí" : "No",
      String(p.orden ?? 0),
    ];
    if (!includeImages) return baseRow;
    const imgs = Array.isArray(p.imagenes)
      ? p.imagenes.map((u) => (u ?? "").trim()).filter(Boolean)
      : [];
    return [...baseRow, imgs[0] ?? "", imgs.slice(1).join(" | ")];
  });
}

export const CUPONES_CSV_HEADERS = [
  "Código",
  "Descripción",
  "Tipo",
  "Valor",
  "Compra mínima (S/)",
  "Tope descuento (S/)",
  "Usos actuales",
  "Usos máximos",
  "Usos por cliente",
  "Válido desde",
  "Válido hasta",
  "Activo",
] as const;

export function mapCuponesToCsvRows(cupones: readonly CuponRow[]): string[][] {
  return cupones.map((c) => [
    c.codigo,
    c.descripcion ?? "",
    c.tipo,
    c.tipo === "delivery_gratis" ? "0" : String(c.valor ?? 0),
    formatMoney(c.monto_minimo ?? 0),
    c.descuento_maximo != null ? formatMoney(c.descuento_maximo) : "",
    String(c.usos_actuales ?? 0),
    c.usos_maximos != null ? String(c.usos_maximos) : "Ilimitado",
    c.usos_por_cliente != null ? String(c.usos_por_cliente) : "Ilimitado",
    c.fecha_inicio ?? "",
    c.fecha_fin ?? "",
    c.activo ? "Sí" : "No",
  ]);
}

export const SUSCRIPTORES_CSV_HEADERS = [
  "Nombre",
  "Teléfono",
  "Correo",
  "Origen",
  "Estado",
  "Fecha registro",
] as const;

export function mapSuscriptoresToCsvRows(suscriptores: readonly SuscriptorRow[]): string[][] {
  return suscriptores.map((s) => [
    s.nombre,
    s.telefono,
    s.email ?? "",
    s.origen ?? "",
    s.activo ? "Activo" : "Baja",
    formatDateLima(s.created_at),
  ]);
}

export const RECLAMACIONES_CSV_HEADERS = [
  "Hoja N°",
  "Fecha",
  "Motivo",
  "Tipo",
  "Consumidor",
  "Documento",
  "Teléfono",
  "Correo",
  "Domicilio",
  "Monto (S/)",
  "Descripción",
  "Detalle",
  "Pedido del consumidor",
] as const;

export function mapReclamacionesToCsvRows(
  reclamaciones: readonly ReclamacionExportRow[],
): string[][] {
  return reclamaciones.map((r) => [
    String(r.numero).padStart(6, "0"),
    formatDateLima(r.fecha),
    r.motivo,
    r.tipo,
    r.nombre,
    r.documento,
    r.telefono,
    r.email,
    r.domicilio ?? "",
    r.monto != null ? formatMoney(r.monto) : "",
    r.descripcion ?? "",
    r.detalle,
    r.pedido,
  ]);
}

export const DISTRITOS_CSV_HEADERS = ["Distrito", "Precio delivery (S/)", "Activo"] as const;

export function mapDistritosToCsvRows(distritos: readonly DistritoRow[]): string[][] {
  return distritos.map((d) => [d.nombre, formatMoney(d.precio_delivery), d.activo ? "Sí" : "No"]);
}

export const CATEGORIAS_CSV_HEADERS = [
  "Nombre",
  "Slug",
  "Categoría padre",
  "Mostrar en menú",
  "Activo",
  "Orden",
  "Descripción",
] as const;

export function mapCategoriasToCsvRows(categorias: readonly CategoriaRow[]): string[][] {
  const byId: Record<string, string> = {};
  for (const c of categorias) byId[c.id] = c.nombre;
  return categorias.map((c) => [
    c.nombre,
    c.slug,
    c.parent_id ? (byId[c.parent_id] ?? "") : "",
    c.mostrar_en_menu !== false ? "Sí" : "No",
    c.activo ? "Sí" : "No",
    String(c.orden ?? 0),
    c.descripcion ?? "",
  ]);
}

export const TESTIMONIOS_CSV_HEADERS = [
  "Nombre",
  "Fuente",
  "Estrellas",
  "Texto",
  "Destacado",
  "Activo",
  "Fecha",
] as const;

export function mapTestimoniosToCsvRows(testimonios: readonly TestimonioRow[]): string[][] {
  return testimonios.map((t) => [
    t.nombre,
    t.fuente,
    String(t.estrellas ?? 5),
    t.texto,
    t.destacado ? "Sí" : "No",
    t.activo ? "Sí" : "No",
    t.fecha ?? formatDateLima(t.created_at),
  ]);
}
