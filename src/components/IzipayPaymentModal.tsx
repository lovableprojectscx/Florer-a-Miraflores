import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, MessageCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import {
  IZIPAY_KRYPTON_CSS_URL,
  IZIPAY_KRYPTON_SCRIPT_URL,
  IZIPAY_KRYPTON_THEME_JS_URL,
  createIzipayPaymentToken,
  getIzipayPublicKey,
  mapIzipayErrorToSpanish,
  verifyIzipayClientPayment,
} from "@/lib/izipay";

declare global {
  interface Window {
    KR?: {
      setFormConfig: (config: Record<string, unknown>) => Promise<unknown>;
      attachForm: (selector: string) => Promise<{ result: { formId: string } }>;
      removeForms: () => Promise<unknown>;
      onSubmit: (
        cb: (paymentData: { rawClientAnswer: string; hash: string }) => boolean | Promise<boolean>,
      ) => Promise<unknown>;
      onError: (
        cb: (event: {
          errorCode?: string;
          errorMessage?: string;
          detailedErrorMessage?: string;
        }) => void,
      ) => Promise<unknown>;
      renderElements: (selector: string) => Promise<unknown>;
    };
  }
}

interface Props {
  open: boolean;
  numeroPedido: string;
  email: string;
  total: number;
  whatsappFallbackUrl: string;
  onPaid: (transactionUuid: string | null) => void;
  onClose: () => void;
}

type ModalStatus = "loading" | "ready" | "verifying" | "error";

let kryptonLoaderPromise: Promise<void> | null = null;

function loadKryptonAssets(publicKey: string): Promise<void> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Solo disponible en navegador."));
  if (window.KR) return Promise.resolve();
  if (kryptonLoaderPromise) return kryptonLoaderPromise;

  kryptonLoaderPromise = new Promise<void>((resolve, reject) => {
    // 1. Cargar CSS del tema oficial Neon de Krypton
    if (!document.querySelector(`link[href="${IZIPAY_KRYPTON_CSS_URL}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = IZIPAY_KRYPTON_CSS_URL;
      document.head.appendChild(link);
    }

    // 2. Cargar script del tema Neon y esperar a que cargue antes de renderizar kr-smart-form
    const loadThemeJs = (): Promise<void> =>
      new Promise<void>((res) => {
        const existingTheme = document.querySelector(
          `script[src="${IZIPAY_KRYPTON_THEME_JS_URL}"]`,
        ) as HTMLScriptElement | null;
        if (existingTheme) {
          res();
          return;
        }
        const themeScript = document.createElement("script");
        themeScript.src = IZIPAY_KRYPTON_THEME_JS_URL;
        themeScript.async = true;
        themeScript.onload = () => res();
        themeScript.onerror = () => res(); // No bloquear el pago si el tema tarda o falla
        document.head.appendChild(themeScript);
      });

    // 3. Cargar script JS principal de Krypton
    const existing = document.querySelector(
      `script[src="${IZIPAY_KRYPTON_SCRIPT_URL}"]`,
    ) as HTMLScriptElement | null;

    if (existing) {
      if (window.KR) {
        void loadThemeJs().then(() => resolve());
        return;
      }
      existing.addEventListener(
        "load",
        () => {
          void loadThemeJs().then(() => resolve());
        },
        { once: true },
      );
      existing.addEventListener(
        "error",
        () => {
          kryptonLoaderPromise = null;
          reject(new Error(mapIzipayErrorToSpanish("NETWORK_ERROR")));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = IZIPAY_KRYPTON_SCRIPT_URL;
    script.async = true;
    script.setAttribute("kr-public-key", publicKey);
    script.setAttribute("kr-language", "es-PE");
    script.onload = () => {
      void loadThemeJs().then(() => {
        if (window.KR) resolve();
        else {
          kryptonLoaderPromise = null;
          reject(new Error(mapIzipayErrorToSpanish("NETWORK_ERROR")));
        }
      });
    };
    script.onerror = () => {
      kryptonLoaderPromise = null;
      reject(new Error(mapIzipayErrorToSpanish("NETWORK_ERROR")));
    };
    document.head.appendChild(script);
  });

  return kryptonLoaderPromise;
}

export function IzipayPaymentModal({
  open,
  numeroPedido,
  email,
  total,
  whatsappFallbackUrl,
  onPaid,
  onClose,
}: Props) {
  const [status, setStatus] = useState<ModalStatus>("loading");
  const [mode, setMode] = useState<"TEST" | "PRODUCTION" | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  const initPayment = useCallback(async () => {
    if (!numeroPedido) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("loading");
    setErrorMessage(null);

    try {
      const publicKey = getIzipayPublicKey();
      if (!publicKey) {
        throw new Error("La clave pública de Izipay no está configurada.");
      }

      const [tokenRes] = await Promise.all([
        createIzipayPaymentToken(numeroPedido, { email, signal: controller.signal }),
        loadKryptonAssets(publicKey),
      ]);

      if (controller.signal.aborted) return;

      setMode(tokenRes.mode);
      if (typeof tokenRes.amountCents === "number" && tokenRes.amountCents > 0) {
        setServerTotal(tokenRes.amountCents / 100);
      }

      const KR = window.KR;
      if (!KR) {
        throw new Error(mapIzipayErrorToSpanish("NETWORK_ERROR"));
      }

      // Limpiar instancia previa si existía (reintentos limpios)
      try {
        await KR.removeForms();
      } catch {
        // Ignorar si no había formularios montados
      }

      await KR.setFormConfig({
        formToken: tokenRes.formToken,
        "kr-language": "es-PE",
      });

      // Evita acumular listeners duplicados en window.KR tras reintentos o StrictMode
      const krAny = KR as unknown as { __fmListenersAttached?: boolean };
      if (!krAny.__fmListenersAttached) {
        krAny.__fmListenersAttached = true;

        await KR.onError((ev) => {
          const msg = mapIzipayErrorToSpanish(
            ev?.errorCode,
            ev?.detailedErrorMessage ?? ev?.errorMessage,
          );
          setErrorMessage(msg);
        });

        await KR.onSubmit(async (paymentData) => {
          setStatus("verifying");
          setErrorMessage(null);
          try {
            const verified = await verifyIzipayClientPayment(
              paymentData.rawClientAnswer,
              paymentData.hash,
            );
            if (verified.paid) {
              onPaidRef.current(verified.transactionUuid);
            } else {
              setStatus("error");
              setErrorMessage(verified.message || mapIzipayErrorToSpanish("REFUSED"));
            }
          } catch (verifyErr) {
            setStatus("error");
            setErrorMessage(
              verifyErr instanceof Error
                ? verifyErr.message
                : mapIzipayErrorToSpanish("NETWORK_ERROR"),
            );
          }
          return false; // Evita recarga completa del navegador
        });
      }

      if (containerRef.current) {
        const smartFormDiv = document.createElement("div");
        smartFormDiv.className = "kr-smart-form";
        smartFormDiv.setAttribute("kr-card-form-expanded", "");
        smartFormDiv.setAttribute("kr-form-token", tokenRes.formToken);
        containerRef.current.replaceChildren(smartFormDiv);
      }

      await KR.renderElements("#izipay-krypton-host");

      if (!controller.signal.aborted) {
        setStatus("ready");
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setStatus("error");
      setErrorMessage(
        err instanceof Error ? err.message : mapIzipayErrorToSpanish("NETWORK_ERROR"),
      );
    }
  }, [numeroPedido, email]);

  useEffect(() => {
    if (!open || !numeroPedido) return;
    initPayment();
    return () => {
      abortRef.current?.abort();
    };
  }, [open, numeroPedido, initPayment]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="izipay-modal-title"
    >
      {/* Overlay */}
      <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" />

      {/* Card */}
      <div className="relative w-full max-w-md bg-[#FDFAF6] p-6 sm:p-8 rounded-2xl border border-[#E8DDD0] shadow-2xl my-auto">
        <button
          type="button"
          onClick={onClose}
          disabled={status === "verifying"}
          aria-label="Cerrar ventana de pago"
          className="absolute top-4 right-4 p-1.5 text-[#8A7A6E] hover:text-[#2C2420] disabled:opacity-40 transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        {/* Cabecera */}
        <div className="text-center mb-5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5EFE6] text-[#5C4D42] text-[11px] font-body mb-3">
            <Lock className="h-3.5 w-3.5 text-[#C4956A]" />
            <span>Pago seguro con Izipay</span>
            {mode === "TEST" && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                SANDBOX
              </span>
            )}
          </div>
          <h2
            id="izipay-modal-title"
            className="font-display italic text-2xl sm:text-3xl text-[#2C2420]"
          >
            Completa tu pago
          </h2>
          <p className="font-body text-xs text-[#8A7A6E] mt-1">
            Pedido <strong className="text-[#2C2420]">{numeroPedido}</strong> · Total{" "}
            <strong className="text-[#2C2420]">S/ {(serverTotal ?? total).toFixed(2)} PEN</strong>
          </p>
        </div>

        {/* Estado: Cargando */}
        {status === "loading" && (
          <div className="py-10 text-center space-y-3" role="status">
            <div className="w-8 h-8 border-2 border-[#C4956A] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-body text-sm text-[#5C4D42]">Conectando con la pasarela segura…</p>
          </div>
        )}

        {/* Estado: Verificando */}
        {status === "verifying" && (
          <div className="py-10 text-center space-y-3" role="status">
            <div className="w-8 h-8 border-2 border-[#25D366] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-body text-sm font-medium text-[#2C2420]">
              Verificando tu pago con el banco…
            </p>
            <p className="font-body text-xs text-[#8A7A6E]">No cierres esta ventana.</p>
          </div>
        )}

        {/* Aviso de error (inline o failover) */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 font-body text-xs sm:text-sm flex items-start gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Contenedor del Formulario Incrustado Krypton */}
        <div
          id="izipay-krypton-host"
          ref={containerRef}
          className={status === "ready" ? "min-h-[180px]" : "hidden"}
        />

        {/* Failover automático ante error o caída de pasarela */}
        {status === "error" && (
          <div className="space-y-3 mt-2">
            <button
              type="button"
              onClick={initPayment}
              className="w-full h-12 bg-[#2C2420] hover:bg-[#1A1513] text-white font-body text-[11px] tracking-widest uppercase font-medium rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Reintentar pago con tarjeta
            </button>
            <a
              href={whatsappFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 bg-[#25D366] hover:bg-[#1fba59] text-white font-body text-[11px] tracking-widest uppercase font-medium rounded-md flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              Finalizar por WhatsApp (Yape / Plin)
            </a>
            <p className="text-center font-body text-[11px] text-[#8A7A6E]">
              Tu pedido <strong>{numeroPedido}</strong> ya está guardado; no perderás tus productos.
            </p>
          </div>
        )}

        {/* Pie de confianza */}
        {status === "ready" && (
          <div className="mt-5 pt-4 border-t border-[#E8DDD0] space-y-2.5">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-body text-[#8A7A6E]">
              <ShieldCheck className="h-4 w-4 text-[#C4956A]" />
              <span>Cifrado SSL 256-bit · Visa, Mastercard, Amex, Diners</span>
            </div>
            <a
              href={whatsappFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center font-body text-xs text-[#5C4D42] hover:text-[#2C2420] underline underline-offset-4"
            >
              ¿Prefieres pagar con Yape, Plin o transferencia? Finalizar por WhatsApp
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
