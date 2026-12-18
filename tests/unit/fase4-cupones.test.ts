import { describe, it, expect } from "vitest";
import { buildWhatsappCarritoMessage, buildWhatsappPedidoMessage } from "@/lib/whatsapp-pedido";

describe("Fase 4 — Cupones de descuento en WhatsApp y flujo de pedido", () => {
  it("incluye código de cupón, descuento y SKU en el mensaje de WhatsApp del pedido", () => {
    const msg = buildWhatsappPedidoMessage({
      numeroPedido: "FM-654321",
      items: [
        {
          id: "prod-1",
          nombre: "Ramo Deluxe",
          precio: 200,
          cantidad: 1,
          imagen: "",
          sku: "FM-ROSA-24",
        },
      ],
      subtotal: 200,
      cuponCodigo: "FLORES15",
      descuento: 30,
      delivery: 15,
      total: 185,
      distritoNombre: "Miraflores",
    });

    expect(msg).toContain("[FM-ROSA-24]");
    expect(msg).toContain("Descuento (FLORES15): -S/ 30.00");
    expect(msg).toContain("*Total: S/ 185.00 PEN*");
  });

  it("muestra delivery GRATIS y cupón aplicado cuando el cupón es de envío gratis", () => {
    const msg = buildWhatsappPedidoMessage({
      numeroPedido: "FM-777888",
      items: [{ id: "prod-1", nombre: "Ramo", precio: 120, cantidad: 1, imagen: "" }],
      subtotal: 120,
      cuponCodigo: "ENVIOFREE",
      descuento: 0,
      delivery: 0,
      total: 120,
      distritoNombre: "San Isidro",
    });

    expect(msg).toContain("Cupón aplicado: ENVIOFREE");
    expect(msg).toContain("Delivery (San Isidro): GRATIS");
  });

  it("incluye cupón, descuento y delivery GRATIS en el mensaje de carrito por WhatsApp", () => {
    const msg = buildWhatsappCarritoMessage({
      items: [
        {
          id: "prod-1",
          nombre: "Box Rosas",
          precio: 200,
          cantidad: 1,
          imagen: "",
          sku: "FM-BOX-01",
        },
      ],
      subtotal: 200,
      cuponCodigo: "AMOR20",
      descuento: 40,
      distritoNombre: "Miraflores",
      delivery: 0,
    });

    expect(msg).toContain("[FM-BOX-01]");
    expect(msg).toContain("Descuento (AMOR20): -S/ 40.00");
    expect(msg).toContain("Delivery (Miraflores): GRATIS");
    expect(msg).toContain("*Total estimado: S/ 160.00 PEN*");
  });
});
