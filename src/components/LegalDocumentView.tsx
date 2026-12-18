import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import { sanitizeAnnouncementLink } from "@/components/AnnouncementBar";
import type { PaginaLegalRow } from "@/types/database";

function sanitizeLegalLink(href?: string): string {
  const trimmed = href?.trim();
  if (!trimmed) return "#";
  if (/^(mailto|tel):/i.test(trimmed)) return trimmed;
  return sanitizeAnnouncementLink(trimmed) ?? "#";
}

interface Props {
  pagina: PaginaLegalRow | null;
  fallback: ReactNode;
}

export function LegalDocumentView({ pagina, fallback }: Props) {
  if (!pagina?.contenido_markdown?.trim()) {
    return <>{fallback}</>;
  }

  return (
    <article className="border border-foreground/15 bg-ivory p-6 sm:p-8 md:p-12 rounded-xs shadow-2xs font-body text-sm sm:text-[15px] text-[#2C2420]/85 leading-relaxed space-y-6">
      <header className="pb-6 border-b border-foreground/15">
        <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-[#2C2420] font-normal leading-tight">
          {pagina.titulo}
        </h1>
        {pagina.ultima_actualizacion?.trim() && (
          <p className="mt-2 text-xs sm:text-sm text-[#8A7A6E] font-light">
            Última actualización: {pagina.ultima_actualizacion}
          </p>
        )}
      </header>

      <div className="space-y-4">
        <ReactMarkdown
          components={{
            h1: ({ children }) => (
              <h2 className="font-display text-xl sm:text-2xl text-[#2C2420] font-normal pt-4">
                {children}
              </h2>
            ),
            h2: ({ children }) => (
              <h2 className="font-display text-xl sm:text-2xl text-[#2C2420] font-normal pt-4">
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3 className="font-display text-lg sm:text-xl text-[#2C2420] font-normal pt-2">
                {children}
              </h3>
            ),
            p: ({ children }) => <p className="leading-relaxed">{children}</p>,
            ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>,
            ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5">{children}</ol>,
            strong: ({ children }) => (
              <strong className="font-semibold text-[#2C2420]">{children}</strong>
            ),
            a: ({ href, children }) => {
              const safeHref = sanitizeLegalLink(href);
              const isExternal = /^https?:\/\//i.test(safeHref);
              return (
                <a
                  href={safeHref}
                  {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="text-[#2C2420] underline underline-offset-2 hover:text-[#C4848A]"
                >
                  {children}
                </a>
              );
            },
          }}
        >
          {pagina.contenido_markdown}
        </ReactMarkdown>
      </div>
    </article>
  );
}
