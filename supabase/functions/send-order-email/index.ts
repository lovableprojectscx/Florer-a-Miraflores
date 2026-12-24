import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const ALLOWED_ORIGINS = [
  "https://floreriamiraflores.com",
  "https://www.floreriamiraflores.com",
  "https://florer-a-miraflores.vercel.app",
];

const FRANJA_LABEL: Record<string, string> = {
  manana: "Mañana (9:00 am – 12:00 pm)",
  tarde: "Tarde (12:00 pm – 5:00 pm)",
  noche: "Noche (5:00 pm – 9:00 pm)",
};

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowDevOrigins = Deno.env.get("ALLOW_DEV_ORIGINS") === "true";
  const isAllowed =
    ALLOWED_ORIGINS.includes(origin) ||
    (allowDevOrigins && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
    /^https:\/\/[a-z0-9-]+-florer-a-miraflores\.vercel\.app$/.test(origin);

  return {
    "Access-Control-Allow-Origin": isAllowed ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string | null | undefined): string {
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

interface ProductoSnapshot {
  nombre: string;
  precio: number;
  cantidad: number;
  sku?: string | null;
}

interface PedidoRow {
  id: string;
  numero: string;
  nombre_cliente: string | null;
  nombre_destinatario: string | null;
  es_anonimo?: boolean | null;
  telefono: string | null;
  email: string | null;
  distrito_id: string | null;
  direccion: string | null;
  referencia: string | null;
  fecha_entrega: string | null;
  hora_entrega: string | null;
  notas: string | null;
  productos: ProductoSnapshot[] | null;
  subtotal: number | null;
  cupon_codigo?: string | null;
  descuento?: number | null;
  delivery: number | null;
  total: number | null;
  estado: string | null;
  izi_transaction_id?: string | null;
  pago_metodo?: string | null;
  pago_estado_detalle?: string | null;
  pago_autorizacion?: string | null;
  pago_autorizado_at?: string | null;
  canal_origen?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  correo_enviado_at: string | null;
  correo_pago_enviado_at?: string | null;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function renderItemRows(items: ProductoSnapshot[]): string {
  return items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;">
          ${escapeHtml(String(item.cantidad))}x ${escapeHtml(item.nombre)}${item.sku ? ` <span style="color:#8A7A6E;font-size:11px;">[${escapeHtml(item.sku)}]</span>` : ""}
        </td>
        <td style="padding:8px 0;border-bottom:1px solid #E8DDD0;color:#2C2420;font-size:14px;text-align:right;white-space:nowrap;">
          ${escapeHtml(formatPen(Number(item.precio) * Number(item.cantidad)))}
        </td>
      </tr>`,
    )
    .join("");
}

function renderItemText(items: ProductoSnapshot[]): string {
  return items
    .map(
      (item) =>
        `- ${item.cantidad}x ${item.nombre}${item.sku ? ` [${item.sku}]` : ""} (${formatPen(Number(item.precio) * Number(item.cantidad))})`,
    )
    .join("\n");
}

function buildAdminEmail(
  pedido: PedidoRow,
  distritoNombre: string,
  mode: "registro" | "pago_autorizado" = "registro",
) {
  const items = Array.isArray(pedido.productos) ? pedido.productos : [];
  const horario = FRANJA_LABEL[pedido.hora_entrega ?? ""] ?? pedido.hora_entrega ?? "";
  const phoneDigits = (pedido.telefono ?? "").replace(/\D/g, "");
  const waHref = phoneDigits ? `https://wa.me/51${phoneDigits.replace(/^51/, "")}` : "";
  const isPaid = mode === "pago_autorizado" || pedido.estado === "pagado";
  const estadoLabel = isPaid
    ? `AUTORIZADO / PAGADO (${pedido.pago_estado_detalle?.trim() || "PAID"})`
    : "Pendiente de confirmación";
  const metodoPagoLabel = pedido.pago_metodo?.trim() || (isPaid ? "Izipay (Tarjeta)" : "Pendiente");
  const autorizacionLabel = pedido.pago_autorizacion?.trim() || pedido.izi_transaction_id?.trim() || "";
  const canalLabel = pedido.canal_origen?.trim() || "Web directa";
  const utmDetalle = [pedido.utm_source, pedido.utm_medium, pedido.utm_campaign]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(" / ");

  const text = [
    isPaid ? `PAGO AUTORIZADO — ${pedido.numero}` : `NUEVO PEDIDO — ${pedido.numero}`,
    `Estado de pago: ${estadoLabel}`,
    `Medio de pago: ${metodoPagoLabel}`,
    autorizacionLabel ? `Autorización / Operación Izipay: ${autorizacionLabel}` : null,
    `Vía de llegada: ${canalLabel}${utmDetalle ? ` (${utmDetalle})` : ""}`,
    "",
    `Cliente: ${pedido.nombre_cliente ?? ""}`,
    `Teléfono: +51 ${pedido.telefono ?? ""}`,
    `Correo: ${pedido.email ?? ""}`,
    "",
    pedido.nombre_destinatario?.trim() ? `Recibe: ${pedido.nombre_destinatario.trim()}` : null,
    pedido.es_anonimo ? "Remitente: ENVÍO ANÓNIMO (no revelar datos del comprador)" : null,
    `Distrito: ${distritoNombre}`,
    `Dirección: ${pedido.direccion ?? ""}`,
    pedido.referencia?.trim() ? `Referencia: ${pedido.referencia.trim()}` : null,
    `Fecha: ${pedido.fecha_entrega ?? ""}`,
    `Horario: ${horario}`,
    pedido.notas?.trim() ? `Notas / Dedicatoria: ${pedido.notas.trim()}` : null,
    "",
    "PRODUCTOS:",
    renderItemText(items),
    "",
    `Subtotal: ${formatPen(Number(pedido.subtotal ?? 0))}`,
    ...(pedido.cupon_codigo || Number(pedido.descuento ?? 0) > 0
      ? [
          Number(pedido.descuento ?? 0) > 0
            ? `Descuento${pedido.cupon_codigo ? ` (${pedido.cupon_codigo})` : ""}: -${formatPen(Number(pedido.descuento ?? 0))}`
            : `Cupón${pedido.cupon_codigo ? ` (${pedido.cupon_codigo})` : ""}: Delivery gratis`,
        ]
      : []),
    `Delivery: ${Number(pedido.delivery ?? 0) === 0 ? "GRATIS" : formatPen(Number(pedido.delivery ?? 0))}`,
    `TOTAL: ${formatPen(Number(pedido.total ?? 0))} PEN`,
    "",
    "Ver en el panel: https://floreriamiraflores.com/admin/pedidos",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const headerBg = isPaid ? "#14532D" : "#2C2420";
  const headerEyebrow = isPaid
    ? "Florería Miraflores · Pago Autorizado"
    : "Florería Miraflores · Nuevo Pedido";
  const statusBoxBg = isPaid ? "#ECFDF5" : "#FEF3C7";
  const statusBoxBorder = isPaid ? "#A7F3D0" : "#FDE68A";
  const statusBoxColor = isPaid ? "#065F46" : "#92400E";

  const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background-color:#FDFAF6;font-family:Arial,Helvetica,sans-serif;color:#2C2420;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E8DDD0;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:${headerBg};padding:20px 24px;color:#FFFFFF;">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#E8DDD0;">${headerEyebrow}</p>
        <h1 style="margin:6px 0 0;font-size:22px;font-weight:600;">Pedido ${escapeHtml(pedido.numero)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <div style="margin:0 0 18px;padding:12px 14px;background:${statusBoxBg};border:1px solid ${statusBoxBorder};border-radius:6px;font-size:13px;line-height:1.6;color:${statusBoxColor};">
          <strong>Estado de pago:</strong> ${escapeHtml(estadoLabel)}<br/>
          <strong>Medio de pago:</strong> ${escapeHtml(metodoPagoLabel)}${
            autorizacionLabel
              ? `<br/><strong>Autorización / Operación:</strong> <span style="font-family:monospace;">${escapeHtml(autorizacionLabel)}</span>`
              : ""
          }<br/>
          <strong>Vía de llegada:</strong> ${escapeHtml(canalLabel)}${
            utmDetalle ? ` <span style="font-size:11px;opacity:0.85;">(${escapeHtml(utmDetalle)})</span>` : ""
          }
        </div>
        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Datos del cliente</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          <strong>Nombre:</strong> ${escapeHtml(pedido.nombre_cliente)}<br/>
          <strong>Teléfono:</strong> +51 ${escapeHtml(pedido.telefono)}${
            waHref ? ` · <a href="${escapeHtml(waHref)}" style="color:#C4848A;">Abrir WhatsApp</a>` : ""
          }<br/>
          <strong>Correo:</strong> ${escapeHtml(pedido.email)}
        </p>
        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Entrega</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          ${pedido.nombre_destinatario?.trim() ? `<strong>Recibe:</strong> ${escapeHtml(pedido.nombre_destinatario.trim())}<br/>` : ""}
          ${pedido.es_anonimo ? `<strong style="color:#92400E;">Remitente:</strong> ENVÍO ANÓNIMO (no revelar datos del comprador)<br/>` : ""}
          <strong>Distrito:</strong> ${escapeHtml(distritoNombre)}<br/>
          <strong>Dirección:</strong> ${escapeHtml(pedido.direccion)}<br/>
          ${pedido.referencia?.trim() ? `<strong>Referencia:</strong> ${escapeHtml(pedido.referencia.trim())}<br/>` : ""}
          <strong>Fecha:</strong> ${escapeHtml(pedido.fecha_entrega)}<br/>
          <strong>Horario:</strong> ${escapeHtml(horario)}${
            pedido.notas?.trim() ? `<br/><strong>Notas / Dedicatoria:</strong> ${escapeHtml(pedido.notas.trim())}` : ""
          }
        </p>
        <h2 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#8A7A6E;">Resumen del pedido</h2>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
          ${renderItemRows(items)}
          <tr>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;">Subtotal</td>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;text-align:right;">${escapeHtml(formatPen(Number(pedido.subtotal ?? 0)))}</td>
          </tr>
          ${
            pedido.cupon_codigo || Number(pedido.descuento ?? 0) > 0
              ? `<tr>
            <td style="padding:4px 0;font-size:14px;color:#15803D;">${Number(pedido.descuento ?? 0) > 0 ? `Descuento${pedido.cupon_codigo ? ` (${escapeHtml(pedido.cupon_codigo)})` : ""}` : `Cupón${pedido.cupon_codigo ? ` (${escapeHtml(pedido.cupon_codigo)})` : ""}`}</td>
            <td style="padding:4px 0;font-size:14px;color:#15803D;text-align:right;">${Number(pedido.descuento ?? 0) > 0 ? `-${escapeHtml(formatPen(Number(pedido.descuento ?? 0)))}` : "Delivery gratis"}</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;">Delivery</td>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;text-align:right;">${Number(pedido.delivery ?? 0) === 0 ? "GRATIS" : escapeHtml(formatPen(Number(pedido.delivery ?? 0)))}</td>
          </tr>
          <tr>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;border-top:1px solid #2C2420;">Total</td>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;text-align:right;border-top:1px solid #2C2420;">${escapeHtml(formatPen(Number(pedido.total ?? 0)))} PEN</td>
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

  return {
    subject: isPaid
      ? `✅ Pago autorizado ${pedido.numero} — ${formatPen(Number(pedido.total ?? 0))} (${metodoPagoLabel})`
      : `Nuevo pedido ${pedido.numero} — ${formatPen(Number(pedido.total ?? 0))}`,
    text,
    html,
  };
}

function formatWhatsappDigits(raw: string | null | undefined, fallback = "51990937273"): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return fallback;
  if (digits.length === 9 && digits.startsWith("9")) return `51${digits}`;
  return digits;
}

function buildClientEmail(
  pedido: PedidoRow,
  distritoNombre: string,
  whatsappPedidosDigits: string,
  mode: "registro" | "pago_autorizado" = "registro",
) {
  const items = Array.isArray(pedido.productos) ? pedido.productos : [];
  const horario = FRANJA_LABEL[pedido.hora_entrega ?? ""] ?? pedido.hora_entrega ?? "";
  const waUrl = `https://wa.me/${whatsappPedidosDigits}?text=${encodeURIComponent(
    `Hola Florería Miraflores, mi pedido es ${pedido.numero}`,
  )}`;
  const isPaid = mode === "pago_autorizado";
  const metodoPagoLabel = pedido.pago_metodo?.trim() || "Izipay (Tarjeta)";
  const autorizacionLabel = pedido.pago_autorizacion?.trim() || pedido.izi_transaction_id?.trim() || "";

  const text = [
    isPaid
      ? `¡Tu pago fue confirmado en Florería Miraflores, ${pedido.nombre_cliente ?? ""}!`
      : `¡Gracias por tu pedido en Florería Miraflores, ${pedido.nombre_cliente ?? ""}!`,
    "",
    `Código de pedido: ${pedido.numero}`,
    ...(isPaid
      ? [
          `Estado del pago: Autorizado (${metodoPagoLabel})`,
          ...(autorizacionLabel ? [`Código de operación: ${autorizacionLabel}`] : []),
        ]
      : []),
    "",
    "Resumen:",
    renderItemText(items),
    "",
    `Subtotal: ${formatPen(Number(pedido.subtotal ?? 0))}`,
    ...(pedido.cupon_codigo || Number(pedido.descuento ?? 0) > 0
      ? [
          Number(pedido.descuento ?? 0) > 0
            ? `Descuento${pedido.cupon_codigo ? ` (${pedido.cupon_codigo})` : ""}: -${formatPen(Number(pedido.descuento ?? 0))}`
            : `Cupón${pedido.cupon_codigo ? ` (${pedido.cupon_codigo})` : ""}: Delivery gratis`,
        ]
      : []),
    `Delivery (${distritoNombre}): ${Number(pedido.delivery ?? 0) === 0 ? "GRATIS" : formatPen(Number(pedido.delivery ?? 0))}`,
    `Total: ${formatPen(Number(pedido.total ?? 0))} PEN`,
    "",
    ...(pedido.nombre_destinatario?.trim() ? [`Recibe: ${pedido.nombre_destinatario.trim()}`] : []),
    ...(pedido.es_anonimo ? ["Remitente: Envío anónimo (no se revelarán tus datos)"] : []),
    `Entrega: ${pedido.direccion ?? ""}`,
    `Fecha y horario: ${pedido.fecha_entrega ?? ""} · ${horario}`,
    "",
    `¿Consultas? Escríbenos por WhatsApp: ${waUrl}`,
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background-color:#FDFAF6;font-family:Arial,Helvetica,sans-serif;color:#2C2420;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E8DDD0;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:${isPaid ? "#ECFDF5" : "#F5EFE6"};padding:24px;text-align:center;border-bottom:1px solid ${isPaid ? "#A7F3D0" : "#E8DDD0"};">
        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${isPaid ? "#065F46" : "#C4848A"};">Florería Miraflores</p>
        <h1 style="margin:8px 0 4px;font-size:24px;font-weight:600;color:#2C2420;">${isPaid ? "¡Tu pago fue confirmado!" : "¡Recibimos tu pedido!"}</h1>
        <p style="margin:0;font-size:14px;color:#5C4D42;">Código de pedido: <strong>${escapeHtml(pedido.numero)}</strong></p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        ${
          isPaid
            ? `<div style="margin:0 0 16px;padding:12px 14px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px;font-size:13px;line-height:1.6;color:#065F46;">
          <strong>Estado del pago:</strong> Autorizado y confirmado<br/>
          <strong>Medio de pago:</strong> ${escapeHtml(metodoPagoLabel)}${
            autorizacionLabel
              ? `<br/><strong>Código de operación:</strong> <span style="font-family:monospace;">${escapeHtml(autorizacionLabel)}</span>`
              : ""
          }
        </div>`
            : ""
        }
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          Hola <strong>${escapeHtml(pedido.nombre_cliente)}</strong>, ${isPaid ? "tu pago se procesó con éxito y ya estamos preparando tu pedido:" : "gracias por elegirnos. Aquí tienes el resumen de tu pedido:"}
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
          ${renderItemRows(items)}
          <tr>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;">Subtotal</td>
            <td style="padding:8px 0 4px;font-size:14px;color:#5C4D42;text-align:right;">${escapeHtml(formatPen(Number(pedido.subtotal ?? 0)))}</td>
          </tr>
          ${
            pedido.cupon_codigo || Number(pedido.descuento ?? 0) > 0
              ? `<tr>
            <td style="padding:4px 0;font-size:14px;color:#15803D;">${Number(pedido.descuento ?? 0) > 0 ? `Descuento${pedido.cupon_codigo ? ` (${escapeHtml(pedido.cupon_codigo)})` : ""}` : `Cupón${pedido.cupon_codigo ? ` (${escapeHtml(pedido.cupon_codigo)})` : ""}`}</td>
            <td style="padding:4px 0;font-size:14px;color:#15803D;text-align:right;">${Number(pedido.descuento ?? 0) > 0 ? `-${escapeHtml(formatPen(Number(pedido.descuento ?? 0)))}` : "Delivery gratis"}</td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;">Delivery (${escapeHtml(distritoNombre)})</td>
            <td style="padding:4px 0;font-size:14px;color:#5C4D42;text-align:right;">${Number(pedido.delivery ?? 0) === 0 ? "GRATIS" : escapeHtml(formatPen(Number(pedido.delivery ?? 0)))}</td>
          </tr>
          <tr>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;border-top:1px solid #2C2420;">Total</td>
            <td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#2C2420;text-align:right;border-top:1px solid #2C2420;">${escapeHtml(formatPen(Number(pedido.total ?? 0)))} PEN</td>
          </tr>
        </table>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;background:#FDFAF6;padding:12px 14px;border:1px solid #E8DDD0;border-radius:6px;">
          ${pedido.nombre_destinatario?.trim() ? `<strong>Recibe:</strong> ${escapeHtml(pedido.nombre_destinatario.trim())}<br/>` : ""}
          ${pedido.es_anonimo ? `<strong style="color:#92400E;">Remitente:</strong> Envío anónimo (no se revelarán tus datos)<br/>` : ""}
          <strong>Entrega:</strong> ${escapeEmailHtmlInline(pedido.direccion)}<br/>
          <strong>Fecha y horario:</strong> ${escapeHtml(pedido.fecha_entrega)} · ${escapeHtml(horario)}
        </p>
        <p style="margin:0;text-align:center;">
          <a href="${escapeHtml(waUrl)}" style="display:inline-block;padding:12px 24px;background:#25D366;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;border-radius:6px;">
            Escribir por WhatsApp
          </a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Confirmación de pedido ${pedido.numero} — Florería Miraflores`,
    text,
    html,
  };
}

function escapeEmailHtmlInline(val: string | null | undefined): string {
  return escapeHtml(val);
}

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido." }, 405, cors);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const smtpHost = Deno.env.get("SMTP_HOST");
    const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "465");
    const smtpUser = Deno.env.get("SMTP_USER");
    const smtpPass = Deno.env.get("SMTP_PASS");
    const smtpFrom = Deno.env.get("SMTP_FROM") ?? `Florería Miraflores <${smtpUser ?? "pedidos@floreriamiraflores.com"}>`;
    const adminTo = Deno.env.get("SMTP_ADMIN_TO") ?? smtpUser ?? "pedidos@floreriamiraflores.com";

    if (!supabaseUrl || !serviceRoleKey || !smtpHost || !smtpUser || !smtpPass) {
      console.error("[send-order-email] Faltan variables de entorno SMTP o Supabase.");
      return jsonResponse({ error: "Servicio de correo no configurado." }, 503, cors);
    }

    const body = (await req.json().catch(() => null)) as {
      numeroPedido?: string;
      email?: string;
      mode?: "registro" | "pago_autorizado";
    } | null;

    const numeroPedido = body?.numeroPedido?.trim() ?? "";
    const email = body?.email?.trim().toLowerCase() ?? "";
    const mode: "registro" | "pago_autorizado" =
      body?.mode === "pago_autorizado" ? "pago_autorizado" : "registro";

    if (mode === "pago_autorizado") {
      const authHeader = req.headers.get("authorization") ?? "";
      const token = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!timingSafeEqualStr(token, serviceRoleKey)) {
        return jsonResponse({ error: "No autorizado." }, 401, cors);
      }
    }

    if (!/^FM-\d{6}$/.test(numeroPedido)) {
      return jsonResponse({ error: "Número de pedido inválido." }, 400, cors);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "Correo inválido." }, 400, cors);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: pedido, error: dbError } = await supabase
      .from("pedidos")
      .select(
        "id, numero, nombre_cliente, nombre_destinatario, es_anonimo, telefono, email, distrito_id, direccion, referencia, fecha_entrega, hora_entrega, notas, productos, subtotal, cupon_codigo, descuento, delivery, total, estado, izi_transaction_id, pago_metodo, pago_estado_detalle, pago_autorizacion, pago_autorizado_at, canal_origen, utm_source, utm_medium, utm_campaign, correo_enviado_at, correo_pago_enviado_at",
      )
      .eq("numero", numeroPedido)
      .maybeSingle<PedidoRow>();

    if (dbError) {
      console.error("[send-order-email] Error consultando pedido:", dbError.message);
      return jsonResponse({ error: "No se pudo consultar el pedido." }, 500, cors);
    }

    const pedidoEmail = (pedido?.email ?? "").trim().toLowerCase();
    if (!pedido || pedidoEmail !== email) {
      return jsonResponse({ error: "Pedido no encontrado." }, 404, cors);
    }

    if (mode === "pago_autorizado" && pedido.estado !== "pagado") {
      return jsonResponse({ ok: true, skipped: true, reason: "not_paid" }, 200, cors);
    }

    const claimCol = mode === "pago_autorizado" ? "correo_pago_enviado_at" : "correo_enviado_at";
    const alreadySent =
      mode === "pago_autorizado" ? pedido.correo_pago_enviado_at : pedido.correo_enviado_at;
    if (alreadySent) {
      return jsonResponse({ ok: true, skipped: true }, 200, cors);
    }

    // Marca atómica antes de enviar para evitar envíos duplicados concurrentes
    const { data: claimed, error: claimError } = await supabase
      .from("pedidos")
      .update({ [claimCol]: new Date().toISOString() })
      .eq("id", pedido.id)
      .is(claimCol, null)
      .select("id")
      .maybeSingle();

    if (claimError || !claimed) {
      return jsonResponse({ ok: true, skipped: true }, 200, cors);
    }

    let distritoNombre = "Lima";
    if (pedido.distrito_id) {
      const { data: distrito } = await supabase
        .from("distritos")
        .select("nombre")
        .eq("id", pedido.distrito_id)
        .maybeSingle<{ nombre: string }>();
      if (distrito?.nombre) distritoNombre = distrito.nombre;
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    let whatsappPedidosDigits = "51990937273";
    const { data: cfg } = await supabase
      .from("config")
      .select("whatsapp_pedidos, whatsapp")
      .limit(1)
      .maybeSingle<{ whatsapp_pedidos: string | null; whatsapp: string | null }>();
    if (cfg?.whatsapp_pedidos || cfg?.whatsapp) {
      whatsappPedidosDigits = formatWhatsappDigits(cfg.whatsapp_pedidos || cfg.whatsapp);
    }

    const adminEmail = buildAdminEmail(pedido, distritoNombre, mode);
    const clientEmail = buildClientEmail(pedido, distritoNombre, whatsappPedidosDigits, mode);
    const clientSubject =
      mode === "pago_autorizado"
        ? `✅ Pago confirmado ${pedido.numero} — Florería Miraflores`
        : clientEmail.subject;

    try {
      await transporter.sendMail({
        from: smtpFrom,
        to: adminTo,
        replyTo: pedidoEmail,
        subject: adminEmail.subject,
        text: adminEmail.text,
        html: adminEmail.html,
      });
    } catch (mailError) {
      // Revertir marca atómica solo si falló el correo principal al admin
      await supabase.from("pedidos").update({ [claimCol]: null }).eq("id", pedido.id);
      console.error(
        "[send-order-email] Error enviando SMTP al admin:",
        mailError instanceof Error ? mailError.message : String(mailError),
      );
      return jsonResponse({ error: "No se pudo enviar el correo." }, 502, cors);
    }

    try {
      await transporter.sendMail({
        from: smtpFrom,
        to: pedidoEmail,
        replyTo: adminTo,
        subject: clientSubject,
        text: clientEmail.text,
        html: clientEmail.html,
      });
    } catch (clientMailErr) {
      // No revertir la marca para evitar duplicar el correo al admin en reintentos
      console.warn(
        "[send-order-email] Correo al admin enviado, pero falló envío al cliente:",
        clientMailErr instanceof Error ? clientMailErr.message : String(clientMailErr),
      );
    }

    return jsonResponse({ ok: true, sent: true }, 200, cors);
  } catch (err) {
    console.error("[send-order-email] Error inesperado:", err instanceof Error ? err.message : String(err));
    return jsonResponse({ error: "Error interno." }, 500, cors);
  }
});
