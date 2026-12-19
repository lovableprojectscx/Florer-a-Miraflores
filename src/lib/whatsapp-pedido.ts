import type { CartItem } from "@/store/cart";

/**
 * Bandera temporal mientras se habilita la pasarela IZIPay en producción
 * (pendiente de desvinculación/cambio de dominio del comercio).
 *
 * Documentación completa y pasos para revertir: `docs/CHECKOUT-TEMPORAL-WHATSAPP.md`
 * - `true`: muestra aviso temporal de pasarela en activación y habilita envío
 *   del carrito/pedido completo por WhatsApp.
 * - `false`: restaura el flujo directo de pasarela online (IZIPay).
 */
export const TEMPORAL_WHATSAPP_CHECKOUT = true;

const DEFAULT_WHATSAPP = "+51 939 777 654";
export const DEFAULT_WHATSAPP_PEDIDOS = "+51 990 937 273";

/**
 * Mensaje prellenado para identificar a los clientes que llegan desde la página web
 * (botón flotante, cabecera, pie de página y enlaces de consulta general).
 */
export const DEFAULT_WHATSAPP_CONTACTO_MENSAJE = "Hola, ¡vengo de la web!";

/**
 * Codifica texto para enlaces wa.me siguiendo RFC 3986 (incluyendo `!`, `'`, `(`, `)` y `*`),
 * para que apps como WhatsApp no recorten el signo de cierre `!` al detectar la URL.
 */
export function encodeWhatsappText(text: string): string {
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Construye el enlace oficial wa.me con mensaje prellenado para identificar
 * leads provenientes de la web y campañas de publicidad.
 */
export function buildWhatsappContactoUrl(
  phone?: string | null,
  customMessage?: string | null,
): string {
  const digits = formatWhatsappPhone(phone);
  const message = customMessage?.trim() || DEFAULT_WHATSAPP_CONTACTO_MENSAJE;
  return `https://wa.me/${digits}?text=${encodeWhatsappText(message)}`;
}

/**
 * Resuelve el número de WhatsApp para confirmación de pedidos y coordinación de entregas.
 * Prioridad: config.whatsapp_pedidos -> DEFAULT_WHATSAPP_PEDIDOS -> config.whatsapp -> DEFAULT_WHATSAPP.
 */
export function resolveWhatsappPedidos(
  config?: {
    whatsapp_pedidos?: string | null;
    whatsapp?: string | null;
  } | null,
): string {
  const custom = config?.whatsapp_pedidos?.trim();
  if (custom) return custom;
  return DEFAULT_WHATSAPP_PEDIDOS;
}

const FRANJA_HORARIA_LABEL: Record<string, string> = {
  manana: "Mañana (9 am – 12 pm)",
  tarde: "Tarde (12 pm – 5 pm)",
  noche: "Noche (5 pm – 9 pm)",
};

export function formatWhatsappPhone(raw?: string | null): string {
  const digits = (raw || DEFAULT_WHATSAPP).replace(/\D/g, "");
  if (!digits) return "51939777654";
  // Si el admin ingresó un celular peruano de 9 dígitos sin código de país (ej. 939777654), anteponer 51
  if (digits.length === 9 && digits.startsWith("9")) {
    return `51${digits}`;
  }
  return digits;
}

function formatCartItemsLines(items: CartItem[]): string {
  return items
    .map(
      (item) =>
        `• ${item.cantidad}x ${item.nombre}${item.sku ? ` [${item.sku}]` : ""} — S/ ${(item.precio * item.cantidad).toFixed(2)}`,
    )
    .join("\n");
}

export interface WhatsappCarritoParams {
  whatsapp?: string | null;
  items: CartItem[];
  subtotal: number;
  cuponCodigo?: string | null;
  descuento?: number;
  distritoNombre?: string | null;
  delivery?: number | null;
  nombre?: string;
  nombreDestinatario?: string;
  esAnonimo?: boolean;
  direccion?: string;
  fechaEntrega?: string;
  horaEntrega?: string;
}

/**
 * Genera el mensaje de WhatsApp con el detalle del carrito actual (y datos parciales
 * del checkout si el cliente ya los completó).
 */
export function buildWhatsappCarritoMessage({
  items,
  subtotal,
  cuponCodigo,
  descuento = 0,
  distritoNombre,
  delivery,
  nombre,
  nombreDestinatario,
  esAnonimo,
  direccion,
  fechaEntrega,
  horaEntrega,
}: Omit<WhatsappCarritoParams, "whatsapp">): string {
  const descuentoVal = Math.max(0, Number(descuento) || 0);
  const subtotalConDescuento = Math.max(0, subtotal - descuentoVal);
  const lines: string[] = [
    "Hola Florería Miraflores, vengo desde su página web y quiero coordinar mi pedido por WhatsApp:",
    "",
    "*Mi carrito:*",
    formatCartItemsLines(items),
    "",
    `Subtotal: S/ ${subtotal.toFixed(2)}`,
    ...(cuponCodigo && descuentoVal > 0
      ? [`Descuento (${cuponCodigo}): -S/ ${descuentoVal.toFixed(2)}`]
      : cuponCodigo
        ? [`Cupón aplicado: ${cuponCodigo}`]
        : []),
  ];

  if (typeof delivery === "number" && (distritoNombre || delivery === 0)) {
    const labelDistrito = distritoNombre ? ` (${distritoNombre})` : "";
    lines.push(
      `Delivery${labelDistrito}: ${delivery === 0 ? "GRATIS" : `S/ ${delivery.toFixed(2)}`}`,
    );
    lines.push(`*Total estimado: S/ ${(subtotalConDescuento + delivery).toFixed(2)} PEN*`);
  } else {
    lines.push(
      `*Total productos: S/ ${subtotalConDescuento.toFixed(2)} PEN* (más delivery según distrito)`,
    );
  }

  const extras: string[] = [];
  if (nombre?.trim()) extras.push(`Nombre: ${nombre.trim()}`);
  if (nombreDestinatario?.trim()) extras.push(`Recibe: ${nombreDestinatario.trim()}`);
  if (esAnonimo) {
    extras.push("Remitente: ENVÍO ANÓNIMO (no revelar datos del comprador)");
  }
  if (distritoNombre) extras.push(`Distrito: ${distritoNombre}`);
  if (direccion?.trim()) extras.push(`Dirección: ${direccion.trim()}`);
  if (fechaEntrega?.trim()) extras.push(`Fecha de entrega: ${fechaEntrega.trim()}`);
  if (horaEntrega?.trim()) {
    extras.push(`Horario: ${FRANJA_HORARIA_LABEL[horaEntrega] ?? horaEntrega}`);
  }

  if (extras.length > 0) {
    lines.push("", "*Datos de entrega:*", ...extras);
  }

  return lines.join("\n");
}

export function buildWhatsappCarritoUrl(params: WhatsappCarritoParams): string {
  const phone = formatWhatsappPhone(params.whatsapp);
  const message = buildWhatsappCarritoMessage(params);
  return `https://wa.me/${phone}?text=${encodeWhatsappText(message)}`;
}

export type MetodoPagoCheckout = "izipay" | "yape_plin" | "transferencia";

const METODO_PAGO_LABEL: Record<MetodoPagoCheckout, string> = {
  izipay: "Tarjeta / Izipay",
  yape_plin: "Yape o Plin",
  transferencia: "Transferencia bancaria",
};

export interface WhatsappPedidoParams {
  whatsapp?: string | null;
  numeroPedido: string;
  pagadoOnline?: boolean;
  metodoPago?: MetodoPagoCheckout;
  items: CartItem[];
  subtotal: number;
  cuponCodigo?: string | null;
  descuento?: number;
  delivery: number;
  total: number;
  nombreCliente?: string;
  nombreDestinatario?: string;
  esAnonimo?: boolean;
  telefono?: string;
  distritoNombre?: string;
  direccion?: string;
  referencia?: string;
  fechaEntrega?: string;
  horaEntrega?: string;
  notas?: string;
}

/**
 * Genera el mensaje completo de WhatsApp para un pedido ya registrado en Supabase (FM-XXXXXX).
 */
export function buildWhatsappPedidoMessage(params: Omit<WhatsappPedidoParams, "whatsapp">): string {
  const intro = params.pagadoOnline
    ? `Hola Florería Miraflores, acabo de pagar mi pedido *${params.numeroPedido}* y quiero coordinar la entrega:`
    : `Hola Florería Miraflores, acabo de registrar mi pedido *${params.numeroPedido}* y quiero coordinar el pago:`;

  const lines: string[] = [
    intro,
    "",
    ...(params.metodoPago && !params.pagadoOnline
      ? [`*Método de pago:* ${METODO_PAGO_LABEL[params.metodoPago]}`, ""]
      : []),
    "*Detalle del pedido:*",
    formatCartItemsLines(params.items),
    "",
    `Subtotal: S/ ${params.subtotal.toFixed(2)}`,
    ...(params.cuponCodigo && params.descuento && params.descuento > 0
      ? [`Descuento (${params.cuponCodigo}): -S/ ${params.descuento.toFixed(2)}`]
      : params.cuponCodigo
        ? [`Cupón aplicado: ${params.cuponCodigo}`]
        : []),
    `Delivery${params.distritoNombre ? ` (${params.distritoNombre})` : ""}: ${params.delivery === 0 ? "GRATIS" : `S/ ${params.delivery.toFixed(2)}`}`,
    `*Total: S/ ${params.total.toFixed(2)} PEN*`,
  ];

  const entregaLines: string[] = [];
  if (params.nombreCliente?.trim()) entregaLines.push(`Cliente: ${params.nombreCliente.trim()}`);
  if (params.telefono?.trim()) entregaLines.push(`Teléfono: +51 ${params.telefono.trim()}`);
  if (params.nombreDestinatario?.trim()) {
    entregaLines.push(`Recibe: ${params.nombreDestinatario.trim()}`);
  }
  if (params.esAnonimo) {
    entregaLines.push("Remitente: ENVÍO ANÓNIMO (no revelar datos del comprador)");
  }
  if (params.distritoNombre?.trim()) entregaLines.push(`Distrito: ${params.distritoNombre.trim()}`);
  if (params.direccion?.trim()) entregaLines.push(`Dirección: ${params.direccion.trim()}`);
  if (params.referencia?.trim()) entregaLines.push(`Referencia: ${params.referencia.trim()}`);
  if (params.fechaEntrega?.trim()) entregaLines.push(`Fecha: ${params.fechaEntrega.trim()}`);
  if (params.horaEntrega?.trim()) {
    entregaLines.push(`Horario: ${FRANJA_HORARIA_LABEL[params.horaEntrega] ?? params.horaEntrega}`);
  }
  if (params.notas?.trim()) entregaLines.push(`Notas: ${params.notas.trim()}`);

  if (entregaLines.length > 0) {
    lines.push("", "*Datos de entrega:*", ...entregaLines);
  }

  return lines.join("\n");
}

export function buildWhatsappPedidoUrl(params: WhatsappPedidoParams): string {
  const phone = formatWhatsappPhone(params.whatsapp);
  const message = buildWhatsappPedidoMessage(params);
  return `https://wa.me/${phone}?text=${encodeWhatsappText(message)}`;
}
