import { beforeEach, describe, expect, it } from "vitest";
import {
  buildMetaCapiPurchasePayload,
  normalizeMetaEmail,
  normalizeMetaPhonePE,
  normalizeMetaText,
  sha256Hex,
  splitMetaName,
} from "@/lib/meta-capi";
import { captureFbclidFromUrl, getMetaAttributionContext } from "@/lib/meta-pixel";

describe("Meta Conversions API (CAPI) — src/lib/meta-capi.ts", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("normaliza texto, correos, teléfonos peruanos y nombres según especificación de Meta", () => {
    expect(normalizeMetaText("  Sofía Ñañez! ")).toBe("sofiananez");
    expect(normalizeMetaEmail("  Cliente@Floreria.COM ")).toBe("cliente@floreria.com");
    expect(normalizeMetaPhonePE("999 600 482")).toBe("51999600482");
    expect(normalizeMetaPhonePE("+51 999-600-482")).toBe("51999600482");
    expect(normalizeMetaPhonePE("0051999600482")).toBe("51999600482");
    expect(splitMetaName("María José García López")).toEqual({
      fn: "maria",
      ln: "josegarcialopez",
    });
  });

  it("calcula SHA-256 hexadecimal correcto (64 chars minúscula)", async () => {
    const hash = await sha256Hex("cliente@floreriamiraflores.com");
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(await sha256Hex("cliente@floreriamiraflores.com"));
  });

  it("construye el payload Purchase con event_id=FM-XXXXXX, moneda PEN, content_ids iguales al Pixel y PII hasheada", async () => {
    const payload = await buildMetaCapiPurchasePayload({
      numero: "FM-456789",
      email: "  Maria@Ejemplo.com ",
      telefono: "+51 999 888 777",
      nombre_cliente: "María García",
      total: 235.5,
      productos: [
        { id: "uuid-prod-1", nombre: "Ramo 5 Tulipanes", precio: 109, cantidad: 2 },
        { id: "uuid-prod-2", nombre: "Chocolates", precio: 17.5, cantidad: 1 },
      ],
      fbp: "fb.1.1700000000000.1234567890",
      fbc: "fb.1.1700000000000.AbCdEfGh",
      client_user_agent: "Mozilla/5.0 Chrome/131.0",
      client_ip_address: "200.10.20.30",
      event_time: 1797629000,
      test_event_code: "TEST12345",
    });

    expect(payload.test_event_code).toBe("TEST12345");
    const data = payload.data as Array<Record<string, unknown>>;
    expect(data).toHaveLength(1);
    const ev = data[0];

    expect(ev.event_name).toBe("Purchase");
    expect(ev.event_id).toBe("FM-456789");
    expect(ev.event_time).toBe(1797629000);
    expect(ev.action_source).toBe("website");
    expect(ev.event_source_url).toBe("https://floreriamiraflores.com/confirmacion");

    const userData = ev.user_data as Record<string, unknown>;
    expect(userData.em).toEqual([await sha256Hex("maria@ejemplo.com")]);
    expect(userData.ph).toEqual([await sha256Hex("51999888777")]);
    expect(userData.fn).toEqual([await sha256Hex("maria")]);
    expect(userData.ln).toEqual([await sha256Hex("garcia")]);
    expect(userData.ct).toEqual([await sha256Hex("lima")]);
    expect(userData.country).toEqual([await sha256Hex("pe")]);
    // fbp y fbc nunca se hashean
    expect(userData.fbp).toBe("fb.1.1700000000000.1234567890");
    expect(userData.fbc).toBe("fb.1.1700000000000.AbCdEfGh");
    expect(userData.client_user_agent).toBe("Mozilla/5.0 Chrome/131.0");
    expect(userData.client_ip_address).toBe("200.10.20.30");

    // Nunca exponer correo o teléfono en claro dentro del payload serializado
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("maria@ejemplo.com");
    expect(serialized).not.toContain("999888777");

    expect(ev.custom_data).toEqual({
      currency: "PEN",
      value: 235.5,
      content_type: "product",
      content_ids: ["uuid-prod-1", "uuid-prod-2"],
      contents: [
        { id: "uuid-prod-1", quantity: 2, item_price: 109 },
        { id: "uuid-prod-2", quantity: 1, item_price: 17.5 },
      ],
      num_items: 3,
      order_id: "FM-456789",
    });
  });

  it("captura fbclid desde URL y construye contexto de atribución _fbc + userAgent", () => {
    const fbc = captureFbclidFromUrl("?utm_source=ig&fbclid=IwAR_Test12345");
    expect(fbc).toMatch(/^fb\.1\.\d+\.IwAR_Test12345$/);

    const ctx = getMetaAttributionContext();
    expect(ctx.fbc).toBe(fbc);
    expect(typeof ctx.client_user_agent).toBe("string");
  });
});
