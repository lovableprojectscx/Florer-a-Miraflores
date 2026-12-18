import { beforeEach, describe, expect, it } from "vitest";
import { CART_STORAGE_KEY, useCartStore } from "@/store/cart";
import { buildNormalizedEdgeCacheUrl } from "@/server";
import {
  __resetGa4StateForTests,
  sanitizeAnalyticsUrl,
  trackGa4AddToCart,
  trackGa4BeginCheckout,
  trackGa4Purchase,
  trackGa4ViewItem,
  trackGa4WhatsappLead,
} from "@/lib/ga4";
import { checkoutSchema, getFechaMinima } from "@/lib/checkout-schema";

describe("Sprint 1 — Persistencia carrito, Edge Cache, GA4 E-Commerce y UX Checkout", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCartStore.setState({ items: [], isOpen: false });
    __resetGa4StateForTests();
    delete window.gtag;
    delete window.dataLayer;
  });

  it("persiste items del carrito en localStorage sin guardar isOpen", () => {
    useCartStore.getState().agregarItem({
      id: "prod-1",
      nombre: "Ramo Rosa",
      precio: 115,
      imagen: "/img.webp",
      cantidad: 2,
    });
    useCartStore.getState().abrirCarrito();

    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { state: { items: unknown[]; isOpen?: boolean } };
    expect(parsed.state.items).toHaveLength(1);
    expect(parsed.state.isOpen).toBeUndefined();
  });

  it("buildNormalizedEdgeCacheUrl elimina fbclid, gclid y utm_* pero conserva parámetros funcionales", () => {
    const adUrl = new URL(
      "https://floreriamiraflores.com/catalogo?q=rosas&utm_source=meta&utm_campaign=navidad&fbclid=IwAR123&gclid=Cj0KC",
    );
    expect(buildNormalizedEdgeCacheUrl(adUrl)).toBe(
      "https://floreriamiraflores.com/catalogo?q=rosas",
    );

    const homeAdUrl = new URL("https://floreriamiraflores.com/?fbclid=abc123&utm_medium=cpc");
    expect(buildNormalizedEdgeCacheUrl(homeAdUrl)).toBe("https://floreriamiraflores.com/");
  });

  it("GA4 conserva utm_*/gclid/fbclid en sanitizeAnalyticsUrl y dispara eventos e-commerce sin duplicar purchase", () => {
    const clean = sanitizeAnalyticsUrl(
      "/producto/miel-rosa",
      "?utm_source=instagram&utm_medium=cpc&fbclid=abc123&email=test@correo.com",
    );
    expect(clean.page_path).toContain("utm_source=instagram");
    expect(clean.page_path).toContain("fbclid=abc123");
    expect(clean.page_path).not.toContain("test@correo.com");

    expect(
      trackGa4ViewItem({ item_id: "p1", item_name: "Miel Rosa", price: 120 }, { forceHost: true }),
    ).toBe(true);
    expect(
      trackGa4AddToCart(
        { item_id: "p1", item_name: "Miel Rosa", price: 120, quantity: 2 },
        { forceHost: true },
      ),
    ).toBe(true);
    expect(
      trackGa4BeginCheckout(
        [{ item_id: "p1", item_name: "Miel Rosa", price: 120, quantity: 2 }],
        240,
        { forceHost: true },
      ),
    ).toBe(true);
    expect(
      trackGa4WhatsappLead({ source: "checkout_whatsapp_btn", value: 240 }, { forceHost: true }),
    ).toBe(true);
    expect(
      trackGa4Purchase(
        {
          transactionId: "FM-123456",
          value: 250,
          shipping: 10,
          paymentType: "izipay",
          items: [{ item_id: "p1", item_name: "Miel Rosa", price: 120, quantity: 2 }],
        },
        { forceHost: true },
      ),
    ).toBe(true);
    // Misma transacción deduplicada
    expect(
      trackGa4Purchase(
        {
          transactionId: "FM-123456",
          value: 250,
          shipping: 10,
          items: [{ item_id: "p1", item_name: "Miel Rosa", price: 120, quantity: 2 }],
        },
        { forceHost: true },
      ),
    ).toBe(false);
  });

  it("checkoutSchema acepta teléfonos con espacios o prefijo +51 y los normaliza a dígitos", () => {
    const base = {
      nombre: "María García",
      email: "maria@correo.com",
      nombre_destinatario: "Ana Torres",
      distrito_id: "dist-1",
      direccion: "Av. Larco 123, Miraflores",
      fecha_entrega: getFechaMinima(),
      hora_entrega: "noche" as const,
      acepto_terminos: true as const,
    };

    const resSpaces = checkoutSchema.safeParse({ ...base, telefono: "999 600 482" });
    expect(resSpaces.success).toBe(true);
    if (resSpaces.success) expect(resSpaces.data.telefono).toBe("999600482");

    const resPrefix = checkoutSchema.safeParse({ ...base, telefono: "+51 999 600 482" });
    expect(resPrefix.success).toBe(true);
    if (resPrefix.success) expect(resPrefix.data.telefono).toBe("999600482");
  });
});
