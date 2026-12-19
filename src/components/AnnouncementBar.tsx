import { useEffect, useState } from "react";
import type { AnuncioBarraItem, ConfigRow } from "@/types/database";
import { ChevronLeft, ChevronRight } from "lucide-react";

const FALLBACK_MESSAGES: AnuncioBarraItem[] = [
  { texto: "¡Pide antes de las 5:00 p.m. y recíbelo el mismo día!" },
  { texto: "Delivery en Miraflores, Surco, Barranco, Lince y San Isidro" },
  { texto: "Consulta por WhatsApp +51 939 777 654" },
];

export const DEFAULT_ANUNCIO_BG = "#FAF8F5";
export const DEFAULT_ANUNCIO_COLOR = "#2C2420";

export function sanitizeHexColor(raw: string | null | undefined, fallback: string): string {
  const trimmed = raw?.trim() ?? "";
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export function sanitizeAnnouncementLink(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return trimmed;
    } catch {
      return null;
    }
  }
  return null;
}

export function resolveAnnouncementMessages(config: ConfigRow | null): AnuncioBarraItem[] {
  if (Array.isArray(config?.anuncio_barra_mensajes)) {
    const custom = config.anuncio_barra_mensajes
      .map((item) => ({
        texto: typeof item?.texto === "string" ? item.texto.trim() : "",
        link: sanitizeAnnouncementLink(item?.link),
      }))
      .filter((item) => item.texto.length > 0);
    if (custom.length > 0) return custom;
  }

  const legacy: AnuncioBarraItem[] = [];
  if (config?.anuncio_barra?.trim()) {
    legacy.push({ texto: config.anuncio_barra.trim() });
  }
  if (config?.whatsapp?.trim()) {
    legacy.push({ texto: `WhatsApp ${config.whatsapp.trim()}` });
  }
  return legacy.length > 0 ? legacy : FALLBACK_MESSAGES;
}

interface Props {
  config: ConfigRow | null;
}

export function AnnouncementBar({ config }: Props) {
  const [idx, setIdx] = useState(0);
  const finalMessages = resolveAnnouncementMessages(config);
  const safeIdx = idx % finalMessages.length;

  useEffect(() => {
    if (config?.anuncio_barra_activo === false || finalMessages.length <= 1) return;
    const t = setTimeout(() => setIdx((n) => (n + 1) % finalMessages.length), 4000);
    return () => clearTimeout(t);
  }, [config?.anuncio_barra_activo, finalMessages.length, safeIdx]);

  if (config?.anuncio_barra_activo === false) {
    return null;
  }

  const current = finalMessages[safeIdx];
  const bg = sanitizeHexColor(config?.anuncio_barra_bg, DEFAULT_ANUNCIO_BG);
  const textColor = sanitizeHexColor(config?.anuncio_barra_color, DEFAULT_ANUNCIO_COLOR);
  const isExternal = current.link ? /^https?:\/\//i.test(current.link) : false;

  const handlePrev = () => {
    setIdx((n) => (n - 1 + finalMessages.length) % finalMessages.length);
  };

  const handleNext = () => {
    setIdx((n) => (n + 1) % finalMessages.length);
  };

  return (
    <div
      data-testid="announcement-bar"
      className="border-b border-[#E8DDD0]/70 py-1.5 sm:py-2 px-2 sm:px-8 relative flex items-center justify-between select-none transition-colors duration-300"
      style={{ backgroundColor: bg, color: textColor }}
    >
      {finalMessages.length > 1 ? (
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Anuncio anterior"
          className="p-2 opacity-80 hover:opacity-100 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex-shrink-0"
          style={{ color: textColor }}
        >
          <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.5} />
        </button>
      ) : (
        <div className="w-7" />
      )}

      <div className="flex-1 text-center px-1 sm:px-2 overflow-hidden">
        {current.link ? (
          <a
            href={current.link}
            {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="font-body text-[10px] sm:text-xs tracking-wider sm:tracking-[0.2em] uppercase font-normal truncate block hover:underline underline-offset-4"
            style={{ color: textColor }}
          >
            {current.texto}
          </a>
        ) : (
          <p
            className="font-body text-[10px] sm:text-xs tracking-wider sm:tracking-[0.2em] uppercase font-normal truncate"
            style={{ color: textColor }}
          >
            {current.texto}
          </p>
        )}
      </div>

      {finalMessages.length > 1 ? (
        <button
          type="button"
          onClick={handleNext}
          aria-label="Siguiente anuncio"
          className="p-2 opacity-80 hover:opacity-100 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex-shrink-0"
          style={{ color: textColor }}
        >
          <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.5} />
        </button>
      ) : (
        <div className="w-7" />
      )}
    </div>
  );
}
