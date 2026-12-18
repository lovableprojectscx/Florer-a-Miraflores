import { supabase } from "@/lib/supabase";

export interface OrderEmailItem {
  nombre: string;
  precio: number;
  cantidad: number;
}

export interface OrderEmailData {
  numero: string;
  nombreCliente: string;
  nombreDestinatario?: string | null;
  esAnonimo?: boolean;
  telefono: string;
  email: string;
  distritoNombre?: string | null;
  direccion: string;
  referencia?: string | null;
  fechaEntrega: string;
  horaEntrega: string;
  notas?: string | null;
  productos: OrderEmailItem[];
  subtotal: number;
  delivery: number;
  total: number;
  estado?: string | null;
}

const FRANJA_LABEL: Record<string, string> = {
  manana: "Mañana (9:00 am – 12:00 pm)",
  tarde: "Tarde (12:00 pm – 5:00 pm)",
  noche: "Noche (5:00 pm – 9:00 pm)",
};

export function escapeEmailHtml(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPen(amount: number): string {
  return `S/ ${Number(amount || 0).toFixed(2)}`;
}

function formatHorario(hora: string): string {
  return FRANJA_LABEL[hora] ?? hora;
}

export function buildOrderEmailAdminText(order: OrderEmailData): string {
  const items = order.productos
    .map((item) => `- ${item.cantidad}x ${item.nombre} (${formatPen(item.precio * item.cantidad)})`)
    .join("\n");

  const lines = [
    `NUEVO PEDIDO RECIBIDO — ${order.numero}`,
    `Estado: ${order.estado === "pagado" ? "PAGADO (Izipay)" : "Pendiente"}`,
    "",
    "DATOS DEL CLIENTE:",
    `Nombre: ${order.nombreCliente}`,
    `Teléfono: +51 ${order.telefono}`,
    `Correo: ${order.email}`,
    "",
    "DATOS DE ENTREGA:",
    ...(order.nombreDestinatario?.trim() ? [`Recibe: ${order.nombreDestinatario.trim()}`] : []),
    ...(order.esAnonimo ? ["Remitente: ENVÍO ANÓNIMO (no revelar datos del comprador)"] : []),
    `Distrito: ${order.distritoNombre || "No especificado"}`,
    `Dirección: ${order.direccion}`,
  ];
  if (order.referencia?.trim()) lines.push(`Referencia: ${order.referencia.trim()}`);
  lines.push(`Fecha: ${order.fechaEntrega}`);
  lines.push(`Horario: ${formatHorario(order.horaEntrega)}`);
  if (order.notas?.trim()) lines.push(`Notas / Dedicatoria: ${order.notas.trim()}`);

  lines.push(
    "",
    "PRODUCTOS:",
    items,
    "",
    `Subtotal: ${formatPen(order.subtotal)}`,
    `Delivery: ${formatPen(order.delivery)}`,
    `TOTAL: ${formatPen(order.total)} PEN`,
    "",
    "Ver en el panel admin: https://floreriamiraflores.com/admin/pedidos",
  );

  return lines.join("\n");
}

export function buildOrderEmailAdminHtml(order: OrderEmailData): string {
  const rows = order.productos
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;">
          ${escapeEmailHtml(String(item.cantidad))}x ${escapeEmailHtml(item.nombre)}
        </td>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;text-align:right;white-space:nowrap;">
          ${escapeEmailHtml(formatPen(item.precio * item.cantidad))}
        </td>
      </tr>`,
    )
    .join("");

  const phoneDigits = order.telefono.replace(/\D/g, "");
  const waClientHref = phoneDigits ? `https://wa.me/51${phoneDigits.replace(/^51/, "")}` : "";

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background-color:#FDFAF6;font-family:Arial,Helvetica,sans-serif;color:#2C2420;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E8DDD0;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:#2C2420;padding:20px 24px;color:#FFFFFF;">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C4848A;">Florería Miraflores · Nuevo Pedido</p>
        <h1 style="margin:6px 0 0;font-size:22px;font-weight:600;">Pedido ${escapeEmailHtml(order.numero)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 16px;font-size:14px;color:#5C4D42;">
          <strong>Estado:</strong> ${escapeEmailHtml(order.estado === "pagado" ? "Pagado online (Izipay)" : "Pendiente de confirmación")}
        </p>

        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Datos del cliente</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          <strong>Nombre:</strong> ${escapeEmailHtml(order.nombreCliente)}<br/>
          <strong>Teléfono:</strong> +51 ${escapeEmailHtml(order.telefono)}${
            waClientHref
              ? ` · <a href="${escapeEmailHtml(waClientHref)}" style="color:#C4848A;">Abrir WhatsApp</a>`
              : ""
          }<br/>
          <strong>Correo:</strong> ${escapeEmailHtml(order.email)}
        </p>

        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Entrega</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          ${order.nombreDestinatario?.trim() ? `<strong>Recibe:</strong> ${escapeEmailHtml(order.nombreDestinatario.trim())}<br/>` : ""}
          ${order.esAnonimo ? `<strong>Remitente:</strong> ENVÍO ANÓNIMO (no revelar datos del comprador)<br/>` : ""}
          <strong>Distrito:</strong> ${escapeEmailHtml(order.distritoNombre || "No especificado")}<br/>
          <strong>Dirección:</strong> ${escapeEmailHtml(order.direccion)}<br/>
          ${order.referencia?.trim() ? `<strong>Referencia:</strong> ${escapeEmailHtml(order.referencia.trim())}<br/>` : ""}
          <strong>Fecha:</strong> ${escapeEmailHtml(order.fechaEntrega)}<br/>
          <strong>Horario:</strong> ${escapeEmailHtml(formatHorario(order.horaEntrega))}${
            order.notas?.trim()
              ? `<br/><strong>Notas / Dedicatoria:</strong> ${escapeEmailHtml(order.notas.trim())}`
              : ""
          }
        </p>

        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Resumen del pedido</h2>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
          ${rows}
          <tr>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;">Subtotal</td>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;text-align:right;">${escapeEmailHtml(formatPen(order.subtotal))}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;">Delivery</td>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;text-align:right;">${escapeEmailHtml(formatPen(order.delivery))}</td>
          </tr>
          <tr>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;border-top:1px solid #2C2420;">Total</td>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;text-align:right;border-top:1px solid #2C2420;">${escapeEmailHtml(formatPen(order.total))} PEN</td>
          </tr>
        </table>

        <p style="margin:20px 0 0;text-align:center;">
          <a href="https://floreriamiraflores.com/admin/pedidos" style="display:inline-block;padding:12px 24px;background:#2C2420;color:#FFFFFF;text-decoration:none;font-size:13px;letter-spacing:1px;text-transform:uppercase;border-radius:4px;">
            Ver pedido en el panel
          </a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOrderEmailClientText(order: OrderEmailData): string {
  const items = order.productos
    .map((item) => `- ${item.cantidad}x ${item.nombre} (${formatPen(item.precio * item.cantidad)})`)
    .join("\n");

  return [
    `¡Gracias por tu pedido en Florería Miraflores, ${order.nombreCliente}!`,
    "",
    `Número de pedido: ${order.numero}`,
    "",
    "Resumen:",
    items,
    "",
    `Subtotal: ${formatPen(order.subtotal)}`,
    `Delivery (${order.distritoNombre || "Lima"}): ${formatPen(order.delivery)}`,
    `Total: ${formatPen(order.total)} PEN`,
    "",
    "Datos de entrega:",
    ...(order.nombreDestinatario?.trim() ? [`Recibe: ${order.nombreDestinatario.trim()}`] : []),
    ...(order.esAnonimo ? ["Remitente: Envío anónimo (no se revelarán tus datos)"] : []),
    `Dirección: ${order.direccion}`,
    `Fecha: ${order.fechaEntrega} · ${formatHorario(order.horaEntrega)}`,
    "",
    `Si deseas coordinar o consultar sobre tu pedido, escríbenos por WhatsApp: https://wa.me/51990937273?text=${encodeURIComponent(`Hola Florería Miraflores, mi pedido es ${order.numero}`)}`,
  ].join("\n");
}

export function buildOrderEmailClientHtml(order: OrderEmailData): string {
  const rows = order.productos
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;">
          ${escapeEmailHtml(String(item.cantidad))}x ${escapeEmailHtml(item.nombre)}
        </td>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;text-align:right;white-space:nowrap;">
          ${escapeEmailHtml(formatPen(item.precio * item.cantidad))}
        </td>
      </tr>`,
    )
    .join("");

  const waUrl = `https://wa.me/51990937273?text=${encodeURIComponent(
    `Hola Florería Miraflores, mi pedido es ${order.numero}`,
  )}`;

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background-color:#FDFAF6;font-family:Arial,Helvetica,sans-serif;color:#2C2420;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E8DDD0;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:#F5EFE6;padding:24px;text-align:center;border-bottom:1px solid #E8DDD0;">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C4848A;">Florería Miraflores</p>
        <h1 style="margin:8px 0 4px;font-size:24px;font-weight:600;color:#2C2420;">¡Recibimos tu pedido!</h1>
        <p style="margin:0;font-size:14px;color:#5C4D42;">Código de pedido: <strong>${escapeEmailHtml(order.numero)}</strong></p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          Hola <strong>${escapeEmailHtml(order.nombreCliente)}</strong>, gracias por elegirnos. Aquí tienes el resumen de tu pedido:
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
          ${rows}
          <tr>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;">Subtotal</td>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;text-align:right;">${escapeEmailHtml(formatPen(order.subtotal))}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;">Delivery (${escapeEmailHtml(order.distritoNombre || "Lima")})</td>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;text-align:right;">${escapeEmailHtml(formatPen(order.delivery))}</td>
          </tr>
          <tr>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;border-top:1px solid #2C2420;">Total</td>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;text-align:right;border-top:1px solid #2C2420;">${escapeEmailHtml(formatPen(order.total))} PEN</td>
          </tr>
        </table>

        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;background:#FDFAF6;padding:12px 14px;border:1px solid #E8DDD0;border-radius:6px;">
          ${order.nombreDestinatario?.trim() ? `<strong>Recibe:</strong> ${escapeEmailHtml(order.nombreDestinatario.trim())}<br/>` : ""}
          ${order.esAnonimo ? `<strong>Remitente:</strong> Envío anónimo (no se revelarán tus datos)<br/>` : ""}
          <strong>Entrega:</strong> ${escapeEmailHtml(order.direccion)}<br/>
          <strong>Fecha y horario:</strong> ${escapeEmailHtml(order.fechaEntrega)} · ${escapeEmailHtml(formatHorario(order.horaEntrega))}
        </p>

        <p style="margin:0;text-align:center;">
          <a href="${escapeEmailHtml(waUrl)}" style="display:inline-block;padding:12px 24px;background:#25D366;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;border-radius:6px;">
            Escribir por WhatsApp
          </a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Dispara la notificación por correo vía Edge Function sin bloquear ni interrumpir el checkout.
 */
export async function notificarPedidoPorCorreo(
  numeroPedido: string,
  email: string,
): Promise<boolean> {
  if (!/^FM-\d{6}$/.test(numeroPedido.trim()) || !email.trim()) {
    return false;
  }
  try {
    const { error } = await supabase.functions.invoke("send-order-email", {
      body: {
        numeroPedido: numeroPedido.trim(),
        email: email.trim().toLowerCase(),
      },
    });
    return !error;
  } catch {
    return false;
  }
}
