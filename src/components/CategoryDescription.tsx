import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface CategoryDescriptionProps {
  descripcion?: string | null;
  className?: string;
}

const COLLAPSE_CHAR_THRESHOLD = 220;

/**
 * Bloque editorial SEO en la parte superior de páginas de categoría y subcategoría.
 * - Si no hay descripción, no ocupa espacio ni renderiza nada.
 * - Si la descripción es extensa (> 220 caracteres o > 2 párrafos), muestra un recorte
 *   visual limpio con botón "Ver más / Ver menos" para no empujar los productos en móvil,
 *   manteniendo el texto completo presente en el DOM SSR para indexación de Google.
 */
export function CategoryDescription({ descripcion, className = "" }: CategoryDescriptionProps) {
  const [expanded, setExpanded] = useState(false);

  const normalized = (descripcion ?? "").trim();
  if (!normalized) return null;

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const isLong = normalized.length > COLLAPSE_CHAR_THRESHOLD || paragraphs.length > 2;

  return (
    <div
      data-testid="category-description"
      className={`mb-5 md:mb-6 max-w-4xl border-l-2 border-[#C4956A]/60 pl-3.5 sm:pl-4 py-0.5 ${className}`.trim()}
    >
      <div
        className={`space-y-2 font-body font-light text-[13.5px] sm:text-sm leading-relaxed text-[#5C4D42] ${
          isLong && !expanded ? "line-clamp-2 sm:line-clamp-3" : ""
        }`}
      >
        {paragraphs.map((paragraph, idx) => (
          <p key={idx} className="whitespace-pre-line">
            {paragraph}
          </p>
        ))}
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] tracking-widest uppercase font-body font-medium text-[#8A5A3B] hover:text-[#2C2420] transition-colors cursor-pointer"
        >
          {expanded ? (
            <>
              Ver menos <ChevronUp className="h-3.5 w-3.5" aria-hidden />
            </>
          ) : (
            <>
              Ver más <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </>
          )}
        </button>
      )}
    </div>
  );
}
