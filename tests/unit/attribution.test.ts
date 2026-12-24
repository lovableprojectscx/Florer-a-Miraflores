import { beforeEach, describe, expect, it } from "vitest";
import {
  captureOrderAttribution,
  getStoredOrderAttribution,
  resolveCanalOrigen,
} from "@/lib/attribution";

describe("Atribución comercial de pedidos (vía de llegada — src/lib/attribution.ts)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("resuelve etiquetas claras para Meta Ads, Instagram, Google Ads, Google orgánico, WhatsApp y Directo", () => {
    expect(resolveCanalOrigen({ utm_source: "ig", utm_medium: "paid_social" })).toBe(
      "Meta Ads · Instagram",
    );
    expect(resolveCanalOrigen({ utm_source: "facebook", fbclid: "abc123" })).toBe(
      "Meta Ads · Facebook",
    );
    expect(resolveCanalOrigen({ fbclid: "IwAR123" })).toBe("Meta Ads");
    expect(resolveCanalOrigen({ gclid: "EAIaIQob" })).toBe("Google Ads");
    expect(resolveCanalOrigen({ utm_source: "google", utm_medium: "cpc" })).toBe("Google Ads");
    expect(resolveCanalOrigen({ utm_source: "whatsapp" })).toBe("WhatsApp");
    expect(
      resolveCanalOrigen({
        referrer: "https://www.google.com/search?q=floreria+miraflores",
        currentHost: "floreriamiraflores.com",
      }),
    ).toBe("Google (Orgánico)");
    expect(
      resolveCanalOrigen({
        referrer: "https://l.instagram.com/",
        currentHost: "floreriamiraflores.com",
      }),
    ).toBe("Instagram");
    expect(
      resolveCanalOrigen({
        referrer: "https://floreriamiraflores.com/catalogo",
        currentHost: "floreriamiraflores.com",
      }),
    ).toBe("Web directa");
    expect(resolveCanalOrigen({})).toBe("Web directa");
  });

  it("persiste first-touch en sessionStorage y no sobrescribe campaña en navegación interna", () => {
    const first = captureOrderAttribution(
      "?utm_source=ig&utm_medium=paid_social&utm_campaign=navidad_2026&fbclid=xyz999",
    );
    expect(first).toEqual({
      canal_origen: "Meta Ads · Instagram",
      utm_source: "ig",
      utm_medium: "paid_social",
      utm_campaign: "navidad_2026",
    });

    // Navegación interna posterior sin parámetros conserva la atribución original
    const next = captureOrderAttribution("");
    expect(next).toEqual(first);
    expect(getStoredOrderAttribution()).toEqual(first);
  });
});
