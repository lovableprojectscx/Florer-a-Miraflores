import { describe, expect, it } from "vitest";
import {
  DEFAULT_WHATSAPP_CONTACTO_MENSAJE,
  DEFAULT_WHATSAPP_PEDIDOS,
  buildWhatsappCarritoMessage,
  buildWhatsappCarritoUrl,
  buildWhatsappContactoUrl,
  buildWhatsappPedidoMessage,
  buildWhatsappPedidoUrl,
  formatWhatsappPhone,
  resolveWhatsappPedidos,
} from "@/lib/whatsapp-pedido";

describe("whatsapp-pedido helpers", () => {
  const sampleItems = [
    { id: "1", nombre: "Ramo Primavera", precio: 85, cantidad: 2, imagen: "/a.webp" },
    { id: "2", nombre: "Box Romántico", precio: 150, cantidad: 1, imagen: "/b.webp" },
  ];

  it("normaliza el número de WhatsApp y usa fallback por defecto", () => {
    expect(formatWhatsappPhone("+51 939 777 654")).toBe("51939777654");
    expect(formatWhatsappPhone(null)).toBe("51939777654");
    expect(formatWhatsappPhone("")).toBe("51939777654");
  });

  it("arma el mensaje y URL del carrito con productos y subtotal", () => {
    const msg = buildWhatsappCarritoMessage({
      items: sampleItems,
      subtotal: 320,
    });

    expect(msg).toContain("• 2x Ramo Primavera — S/ 170.00");
    expect(msg).toContain("• 1x Box Romántico — S/ 150.00");
    expect(msg).toContain("Subtotal: S/ 320.00");

    const url = buildWhatsappCarritoUrl({
      whatsapp: "+51 999 111 222",
      items: sampleItems,
      subtotal: 320,
      distritoNombre: "Miraflores",
      delivery: 15,
    });

    expect(url).toContain("https://wa.me/51999111222?text=");
    const decoded = decodeURIComponent(url.split("?text=")[1]);
    expect(decoded).toContain("Delivery (Miraflores): S/ 15.00");
    expect(decoded).toContain("Total estimado: S/ 335.00 PEN");
  });

  it("arma el mensaje y URL del pedido registrado con FM-XXXXXX y datos de entrega", () => {
    const msg = buildWhatsappPedidoMessage({
      numeroPedido: "FM-123456",
      metodoPago: "yape_plin",
      items: sampleItems,
      subtotal: 320,
      delivery: 15,
      total: 335,
      nombreCliente: "Sofía Pérez",
      nombreDestinatario: "Ana Torres",
      telefono: "987654321",
      distritoNombre: "San Isidro",
      direccion: "Av. Conquistadores 450",
      fechaEntrega: "2026-12-20",
      horaEntrega: "tarde",
    });

    expect(msg).toContain("FM-123456");
    expect(msg).toContain("*Método de pago:* Yape o Plin");
    expect(msg).toContain("• 2x Ramo Primavera — S/ 170.00");
    expect(msg).toContain("Delivery (San Isidro): S/ 15.00");
    expect(msg).toContain("*Total: S/ 335.00 PEN*");
    expect(msg).toContain("Cliente: Sofía Pérez");
    expect(msg).toContain("Recibe: Ana Torres");
    expect(msg).toContain("Horario: Tarde (12 pm – 5 pm)");

    const url = buildWhatsappPedidoUrl({
      numeroPedido: "FM-123456",
      items: sampleItems,
      subtotal: 320,
      delivery: 15,
      total: 335,
    });

    expect(url).toContain("https://wa.me/51939777654?text=");
    expect(decodeURIComponent(url)).toContain("FM-123456");
  });

  it("resuelve whatsapp_pedidos desde config y usa +51 990 937 273 por defecto", () => {
    expect(resolveWhatsappPedidos({ whatsapp_pedidos: "+51 999 000 111" })).toBe("+51 999 000 111");
    expect(resolveWhatsappPedidos({ whatsapp_pedidos: "  " })).toBe(DEFAULT_WHATSAPP_PEDIDOS);
    expect(resolveWhatsappPedidos(null)).toBe(DEFAULT_WHATSAPP_PEDIDOS);
    expect(DEFAULT_WHATSAPP_PEDIDOS).toBe("+51 990 937 273");
  });

  it("cuando pagadoOnline es true pide coordinar la entrega en lugar de coordinar el pago", () => {
    const msg = buildWhatsappPedidoMessage({
      numeroPedido: "FM-654321",
      pagadoOnline: true,
      items: sampleItems,
      subtotal: 320,
      delivery: 15,
      total: 335,
    });
    expect(msg).toContain("acabo de pagar mi pedido *FM-654321* y quiero coordinar la entrega");
    expect(msg).not.toContain("coordinar el pago");
  });

  it("construye enlace de contacto general con mensaje identificador de origen web", () => {
    const urlDefault = buildWhatsappContactoUrl();
    expect(urlDefault).toBe(
      "https://wa.me/51939777654?text=Hola%2C%20%C2%A1vengo%20de%20la%20web%21",
    );
    expect(urlDefault.endsWith("%21")).toBe(true);
    expect(decodeURIComponent(urlDefault)).toContain(DEFAULT_WHATSAPP_CONTACTO_MENSAJE);

    const urlCustom = buildWhatsappContactoUrl("+51 990 937 273", "Consulta personalizada web");
    expect(urlCustom).toBe(
      `https://wa.me/51990937273?text=${encodeURIComponent("Consulta personalizada web")}`,
    );
  });
});
