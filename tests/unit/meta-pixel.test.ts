import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setStoredAnalyticsConsent } from "@/lib/ga4";
import {
  META_PIXEL_DEFAULT_ID,
  META_PIXEL_SCRIPT_URL,
  __resetMetaPixelForTests,
  getMetaPixelId,
  initMetaPixel,
  revokeMetaPixelConsent,
  trackMetaAddToCart,
  trackMetaContact,
  trackMetaInitiateCheckout,
  trackMetaPageView,
  trackMetaPurchase,
  trackMetaViewContent,
} from "@/lib/meta-pixel";
import { useCartStore } from "@/store/cart";

describe("Meta Pixel (src/lib/meta-pixel.ts)", () => {
  beforeEach(() => {
    __resetMetaPixelForTests();
    window.localStorage.clear();
    window.sessionStorage.clear();
    delete window.fbq;
    delete window._fbq;
    document
      .querySelectorAll(`script[src="${META_PIXEL_SCRIPT_URL}"]`)
      .forEach((el) => el.remove());
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("expone el Pixel ID oficial por defecto (1571387174798452)", () => {
    expect(getMetaPixelId()).toBe(META_PIXEL_DEFAULT_ID);
    expect(getMetaPixelId()).toBe("1571387174798452");
  });

  it("no inicializa ni dispara eventos en hosts no productivos (localhost) salvo forceHost", () => {
    expect(initMetaPixel()).toBe(false);
    expect(window.fbq).toBeUndefined();
    expect(document.querySelector(`script[src="${META_PIXEL_SCRIPT_URL}"]`)).toBeNull();
  });

  it("inicializa fbq una sola vez, inyecta fbevents.js y respeta consentimiento denied", () => {
    setStoredAnalyticsConsent("denied");
    expect(initMetaPixel({ forceHost: true })).toBe(false);
    expect(window.fbq).toBeUndefined();

    setStoredAnalyticsConsent("granted");
    expect(initMetaPixel({ forceHost: true })).toBe(true);
    expect(typeof window.fbq).toBe("function");
    expect(document.querySelectorAll(`script[src="${META_PIXEL_SCRIPT_URL}"]`)).toHaveLength(1);
    expect(Array.from((window.fbq?.queue?.[0] as ArrayLike<unknown>) ?? [])).toEqual([
      "init",
      META_PIXEL_DEFAULT_ID,
    ]);

    // Re-invocar no duplica el script ni el init
    expect(initMetaPixel({ forceHost: true })).toBe(true);
    expect(document.querySelectorAll(`script[src="${META_PIXEL_SCRIPT_URL}"]`)).toHaveLength(1);
    expect(window.fbq?.queue).toHaveLength(1);
  });

  it("excluye /admin y deduplica PageView en navegación SPA", () => {
    expect(trackMetaPageView("/admin/pedidos", "", { forceHost: true })).toBe(false);
    expect(trackMetaPageView("/admin-login", "", { forceHost: true })).toBe(false);

    expect(trackMetaPageView("/catalogo", "?categoria=rosas", { forceHost: true })).toBe(true);
    expect(trackMetaPageView("/catalogo", "?categoria=rosas", { forceHost: true })).toBe(false);
    expect(trackMetaPageView("/producto/miel-rosa", "", { forceHost: true })).toBe(true);

    const pageViews = (window.fbq?.queue ?? [])
      .map((call) => Array.from(call as ArrayLike<unknown>))
      .filter((call) => call[0] === "track" && call[1] === "PageView");
    expect(pageViews).toHaveLength(2);
  });

  it("envía eventos e-commerce (ViewContent, AddToCart, InitiateCheckout, Contact, Purchase) en PEN y deduplica Purchase por eventID", () => {
    expect(
      trackMetaViewContent(
        { id: "p1", name: "Ramo Miel Rosa", price: 120, category: "Ramos" },
        { forceHost: true },
      ),
    ).toBe(true);

    expect(
      trackMetaAddToCart(
        { id: "p1", name: "Ramo Miel Rosa", price: 120, quantity: 2 },
        { forceHost: true },
      ),
    ).toBe(true);

    expect(
      trackMetaInitiateCheckout(
        [{ id: "p1", name: "Ramo Miel Rosa", price: 120, quantity: 2 }],
        240,
        { forceHost: true },
      ),
    ).toBe(true);

    expect(
      trackMetaContact(
        {
          source: "checkout_whatsapp_btn",
          value: 255,
          items: [{ id: "p1", name: "Ramo Miel Rosa", price: 120, quantity: 2 }],
        },
        { forceHost: true },
      ),
    ).toBe(true);

    expect(
      trackMetaPurchase(
        {
          transactionId: "FM-123456",
          value: 255,
          items: [{ id: "p1", name: "Ramo Miel Rosa", price: 120, quantity: 2 }],
        },
        { forceHost: true },
      ),
    ).toBe(true);

    // Recarga de /confirmacion con el mismo FM-123456 no debe duplicar Purchase
    expect(
      trackMetaPurchase(
        {
          transactionId: "FM-123456",
          value: 255,
          items: [{ id: "p1", name: "Ramo Miel Rosa", price: 120, quantity: 2 }],
        },
        { forceHost: true },
      ),
    ).toBe(false);

    const queue = (window.fbq?.queue ?? []).map((c) => Array.from(c as ArrayLike<unknown>));
    const pageViewIdx = queue.findIndex((c) => c[0] === "track" && c[1] === "PageView");
    const viewContentIdx = queue.findIndex((c) => c[0] === "track" && c[1] === "ViewContent");
    expect(pageViewIdx).toBeGreaterThanOrEqual(0);
    expect(viewContentIdx).toBeGreaterThan(pageViewIdx);

    const purchaseCalls = queue.filter((c) => c[0] === "track" && c[1] === "Purchase");
    expect(purchaseCalls).toHaveLength(1);
    expect(purchaseCalls[0][2]).toMatchObject({
      content_ids: ["p1"],
      content_type: "product",
      num_items: 2,
      value: 255,
      currency: "PEN",
    });
    expect(purchaseCalls[0][3]).toEqual({ eventID: "FM-123456" });
  });

  it("revoca consentimiento en Meta Pixel al llamar revokeMetaPixelConsent", () => {
    expect(initMetaPixel({ forceHost: true })).toBe(true);
    revokeMetaPixelConsent();
    const queue = (window.fbq?.queue ?? []).map((c) => Array.from(c as ArrayLike<unknown>));
    expect(queue).toContainEqual(["consent", "revoke"]);
  });

  it("mantiene exactamente el mismo product.id en content_ids y currency PEN en todo el embudo e-commerce", () => {
    const productId = "550e8400-e29b-41d4-a716-446655440000";
    const item = { id: productId, name: "Box Rosas Rojas", price: 185.5, quantity: 2 };

    trackMetaViewContent(item, { forceHost: true });
    trackMetaAddToCart(item, { forceHost: true });
    trackMetaInitiateCheckout([item], 371, { forceHost: true });
    trackMetaPurchase(
      { transactionId: "FM-777111", value: 386, items: [item] },
      { forceHost: true },
    );

    const queue = (window.fbq?.queue ?? []).map((c) => Array.from(c as ArrayLike<unknown>));
    const events = ["ViewContent", "AddToCart", "InitiateCheckout", "Purchase"];
    for (const ev of events) {
      const call = queue.find((c) => c[0] === "track" && c[1] === ev);
      expect(call, `Falta el evento ${ev}`).toBeDefined();
      const payload = call![2] as { content_ids?: string[]; currency?: string; value?: number };
      expect(payload.content_ids).toEqual([productId]);
      expect(payload.currency).toBe("PEN");
      expect(typeof payload.value).toBe("number");
      expect(payload.value).toBeGreaterThan(0);
    }

    // useCartStore.agregarItem también dispara AddToCart en hosts productivos (en localhost es no-op seguro)
    useCartStore.setState({ items: [], isOpen: false });
    useCartStore.getState().agregarItem({
      id: productId,
      nombre: "Box Rosas Rojas",
      precio: 185.5,
      imagen: "/box.webp",
      cantidad: 1,
    });
    expect(useCartStore.getState().items).toHaveLength(1);
    useCartStore.setState({ items: [], isOpen: false });
  });
});
