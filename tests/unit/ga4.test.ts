import { beforeEach, describe, expect, it } from "vitest";
import {
  GA4_DEFAULT_MEASUREMENT_ID,
  __resetGa4StateForTests,
  getGa4MeasurementId,
  getStoredAnalyticsConsent,
  initGa4WithConsent,
  isAllowedAnalyticsHost,
  isBlockedOutboundUrl,
  revokeGa4Consent,
  sanitizeAnalyticsUrl,
  setStoredAnalyticsConsent,
  shouldExcludeRoute,
  shouldHideConsentBanner,
  trackGa4PageView,
} from "@/lib/ga4";

describe("GA4 — Consentimiento opcional, sin PII, sin publicidad y sin vistas duplicadas", () => {
  beforeEach(() => {
    __resetGa4StateForTests();
    window.localStorage.clear();
    delete window.gtag;
    delete window.dataLayer;
    document.head
      .querySelectorAll('script[src*="googletagmanager.com"]')
      .forEach((el) => el.remove());
  });

  it("resuelve el ID de medición configurado G-4HSLRVWWFQ y restringe hosts a producción", () => {
    expect(getGa4MeasurementId()).toBe(GA4_DEFAULT_MEASUREMENT_ID);
    expect(isAllowedAnalyticsHost("floreriamiraflores.com")).toBe(true);
    expect(isAllowedAnalyticsHost("www.floreriamiraflores.com")).toBe(true);
    expect(isAllowedAnalyticsHost("localhost")).toBe(false);
    expect(isAllowedAnalyticsHost("florer-a-miraflores.vercel.app")).toBe(false);
  });

  it("excluye rutas de administración y oculta el banner en admin, checkout y confirmación", () => {
    expect(shouldExcludeRoute("/admin")).toBe(true);
    expect(shouldExcludeRoute("/admin/pedidos")).toBe(true);
    expect(shouldExcludeRoute("/admin-login")).toBe(true);
    expect(shouldExcludeRoute("/producto/miel-rosa")).toBe(false);

    expect(shouldHideConsentBanner("/checkout")).toBe(true);
    expect(shouldHideConsentBanner("/confirmacion")).toBe(true);
    expect(shouldHideConsentBanner("/admin/productos")).toBe(true);
    expect(shouldHideConsentBanner("/catalogo")).toBe(false);
  });

  it("elimina parámetros de pedidos, correos, teléfonos y enlaces de WhatsApp de las URLs", () => {
    // /confirmacion elimina el 100% de los query params
    const conf = sanitizeAnalyticsUrl(
      "/confirmacion",
      "?numero=FM-967812&email=cliente@correo.com&pagado=1",
    );
    expect(conf.page_path).toBe("/confirmacion");
    expect(conf.page_location).toBe("https://floreriamiraflores.com/confirmacion");

    // /checkout elimina el 100% de los query params
    const chk = sanitizeAnalyticsUrl("/checkout", "?email=a@b.com&telefono=999888777");
    expect(chk.page_path).toBe("/checkout");

    // /catalogo conserva solo parámetros seguros y descarta PII/WhatsApp
    const cat = sanitizeAnalyticsUrl(
      "/catalogo",
      "?sort=precio_asc&categoria=rosas&email=foo@bar.com&numero=FM-123456&tag=https://wa.me/51939777654",
    );
    expect(cat.page_path).toBe("/catalogo?sort=precio_asc&categoria=rosas");
    expect(cat.page_location).not.toContain("foo@bar.com");
    expect(cat.page_location).not.toContain("FM-123456");
    expect(cat.page_location).not.toContain("wa.me");
  });

  it("bloquea URLs salientes de WhatsApp, mailto, tel y cualquier enlace con PII", () => {
    expect(isBlockedOutboundUrl("https://wa.me/51939777654?text=Hola%20FM-123456")).toBe(true);
    expect(isBlockedOutboundUrl("https://api.whatsapp.com/send?phone=51939777654")).toBe(true);
    expect(isBlockedOutboundUrl("mailto:pedidos@floreriamiraflores.com")).toBe(true);
    expect(isBlockedOutboundUrl("tel:+51939777654")).toBe(true);
    expect(isBlockedOutboundUrl("https://floreriamiraflores.com/producto/miel-rosa")).toBe(false);
  });

  it("no carga gtag.js ni envía page_view si el usuario rechazó cookies (denied)", () => {
    setStoredAnalyticsConsent("denied");
    expect(initGa4WithConsent({ forceHost: true })).toBe(false);
    expect(trackGa4PageView("/producto/miel-rosa", "", { forceHost: true })).toBe(false);
    expect(document.head.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
  });

  it("carga gtag.js automáticamente por defecto (y con consentimiento) sin publicidad, con send_page_view=false y sin duplicar vistas SPA", () => {
    expect(getStoredAnalyticsConsent()).toBeNull();

    const ok = initGa4WithConsent({ forceHost: true });
    expect(ok).toBe(true);

    const script = document.head.querySelector(
      `script[src="https://www.googletagmanager.com/gtag/js?id=${GA4_DEFAULT_MEASUREMENT_ID}"]`,
    );
    expect(script).not.toBeNull();

    const calls = (window.dataLayer ?? []) as ArrayLike<unknown>[];
    expect(calls.length).toBeGreaterThan(0);
    // Verificar que cada entrada en dataLayer sea un objeto Arguments real (requisito de gtag.js)
    for (const entry of calls) {
      expect(Object.prototype.toString.call(entry)).toBe("[object Arguments]");
    }
    const configCall = calls.find((c) => c[0] === "config");
    expect(configCall).toBeDefined();
    expect(configCall?.[1]).toBe(GA4_DEFAULT_MEASUREMENT_ID);
    expect(configCall?.[2]).toMatchObject({
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      anonymize_ip: true,
    });

    const updateCall = calls.find((c) => c[0] === "consent" && c[1] === "update");
    expect(updateCall?.[2]).toEqual({
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });

    // Primera vista -> se envía
    expect(trackGa4PageView("/producto/miel-rosa", "", { forceHost: true })).toBe(true);
    // Misma ruta repetida (StrictMode / re-render) -> deduplicada
    expect(trackGa4PageView("/producto/miel-rosa", "", { forceHost: true })).toBe(false);
    // Nueva ruta -> se envía
    expect(trackGa4PageView("/catalogo", "?sort=precio_asc", { forceHost: true })).toBe(true);
    // Ruta admin -> nunca se envía
    expect(trackGa4PageView("/admin/pedidos", "", { forceHost: true })).toBe(false);

    const pageViews = calls.filter((c) => c[0] === "event" && c[1] === "page_view");
    expect(pageViews).toHaveLength(2);

    // Revocar consentimiento detiene el tracking
    revokeGa4Consent();
    expect(trackGa4PageView("/nosotros", "", { forceHost: true })).toBe(false);
  });
});
