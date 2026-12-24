import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  getStoredAnalyticsConsent,
  initGa4WithConsent,
  revokeGa4Consent,
  setStoredAnalyticsConsent,
  shouldHideConsentBanner,
  trackGa4PageView,
  type AnalyticsConsentState,
} from "@/lib/ga4";
import { captureOrderAttribution } from "@/lib/attribution";
import {
  captureFbclidFromUrl,
  initMetaPixel,
  revokeMetaPixelConsent,
  trackMetaPageView,
} from "@/lib/meta-pixel";

/**
 * Gestiona el consentimiento opcional previo de Google Analytics 4 (sin publicidad ni PII)
 * y envía vistas de página sanitizadas sin duplicados durante la navegación SPA.
 */
export function AnalyticsConsentBanner() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  const [hydrated, setHydrated] = useState(false);
  const [consent, setConsent] = useState<AnalyticsConsentState | null>(null);

  // Leer preferencia guardada solo en cliente tras hidratación
  useEffect(() => {
    const stored = getStoredAnalyticsConsent();
    setConsent(stored);
    setHydrated(true);
    if (stored !== "denied") {
      initGa4WithConsent();
      initMetaPixel();
    }
  }, []);

  // Registrar 1 vista sanitizada por cambio de ruta salvo rechazo explícito
  useEffect(() => {
    if (!hydrated) return;
    captureOrderAttribution(searchStr);
    if (consent === "denied") return;
    captureFbclidFromUrl(searchStr);
    trackGa4PageView(pathname, searchStr);
    trackMetaPageView(pathname, searchStr);
  }, [hydrated, consent, pathname, searchStr]);

  const handleAccept = () => {
    setStoredAnalyticsConsent("granted");
    setConsent("granted");
    if (initGa4WithConsent()) {
      trackGa4PageView(pathname, searchStr);
    }
    if (initMetaPixel()) {
      trackMetaPageView(pathname, searchStr);
    }
  };

  const handleDecline = () => {
    revokeGa4Consent();
    revokeMetaPixelConsent();
    setConsent("denied");
  };

  if (!hydrated || consent !== null || shouldHideConsentBanner(pathname)) {
    return null;
  }

  return (
    <aside
      aria-label="Aviso de cookies"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-40 bg-[#FDFAF6] border border-[#E8DDD0] rounded-xl shadow-lg p-4 text-[#2C2420]"
    >
      <p className="font-body text-xs sm:text-[13px] leading-relaxed text-[#5C4D42]">
        Usamos cookies opcionales de análisis y medición publicitaria para mejorar tu experiencia en
        la tienda y optimizar nuestras campañas.{" "}
        <Link
          to="/privacidad"
          className="underline underline-offset-2 text-[#2C2420] hover:text-[#A34E55]"
        >
          Política de privacidad
        </Link>
        .
      </p>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleDecline}
          className="px-3.5 py-2 text-xs font-body font-medium text-[#5C4D42] border border-[#E8DDD0] hover:border-[#2C2420] hover:text-[#2C2420] rounded-md transition-colors cursor-pointer"
        >
          Solo esenciales
        </button>
        <button
          type="button"
          onClick={handleAccept}
          className="px-3.5 py-2 text-xs font-body font-medium bg-[#2C2420] hover:bg-[#1A1513] text-white rounded-md transition-colors cursor-pointer"
        >
          Aceptar cookies
        </button>
      </div>
    </aside>
  );
}
