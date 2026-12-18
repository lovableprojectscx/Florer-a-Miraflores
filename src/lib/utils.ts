import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove accent marks
    .replace(/ñ/g, "n")
    .replace(/\s+/g, "-") // replace spaces with -
    .replace(/[^\w-]+/g, "") // remove all non-word chars except hyphen
    .replace(/--+/g, "-") // replace multiple - with single -
    .replace(/^-+/, "") // trim - from start
    .replace(/-+$/, ""); // trim - from end
}

/**
 * Devuelve el segmento URL canónico para `/producto/$id`.
 * Usa el `slug` único almacenado en BD (ej. `miel-rosa`); si no está presente
 * (mocks/datos locales sin slug), cae al formato legado `slugify(nombre)-id`.
 */
export function getProductoSlug(producto: {
  id: string;
  nombre: string;
  slug?: string | null;
}): string {
  const cleanSlug = producto.slug?.trim();
  if (cleanSlug) return cleanSlug;
  return `${slugify(producto.nombre)}-${producto.id}`;
}

export function extractIdFromSlug(slug: string): string {
  // If it's a UUID, return it directly
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(slug)) {
    return slug;
  }

  // If it ends with a UUID (separated by a hyphen)
  const uuidSuffixRegex = /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  const match = slug.match(uuidSuffixRegex);
  if (match) {
    return match[1];
  }

  // Fallback: search for local product IDs
  const localIds = [
    "box-romantico",
    "velvet-box",
    "aurora",
    "pampas-nacimiento",
    "ramo-primavera",
    "arreglo-especial",
    "box-sorpresa",
  ];
  for (const localId of localIds) {
    if (slug === localId || slug.endsWith("-" + localId)) {
      return localId;
    }
  }

  return slug;
}

/**
 * Normaliza y enriquece descripciones de productos para renderizado Markdown:
 * - Convierte viñetas unicode (•, ·, ⁃, ▪, ▫) al inicio de línea en guiones Markdown "- "
 * - Añade doble espacio al final de líneas normales para respetar saltos de línea suaves
 * - Respeta párrafos vacíos y listas nativas
 */
export function formatProductMarkdown(text: string | null | undefined): string {
  if (!text) return "";

  const normalized = text.replace(/\r\n/g, "\n");

  return normalized
    .split("\n")
    .map((rawLine) => {
      // Convertir viñetas unicode o guiones largos al inicio en "- "
      const line = rawLine.replace(/^[\t ]*[•·⁃▪▫–—]\s*/, "- ");

      // Si es un item de lista (- o * o 1.), dejarlo tal cual para que forme <ul> / <ol>
      if (/^[\t ]*([*\-+]|\d+\.)\s/.test(line)) {
        return line;
      }

      // Si la línea está vacía, dejarla vacía (para separar párrafos limpios)
      if (line.trim() === "") {
        return "";
      }

      // Línea de texto normal: agregar dos espacios al final para respetar salto de línea simple
      return line + "  ";
    })
    .join("\n");
}

/**
 * Remueve formato Markdown para meta tags SEO (og:description, etc.)
 */
export function stripMarkdown(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/^[\t ]*[•·⁃▪▫–—*\-+]\s*/gm, "")
    .replace(/[*_~`#]/g, "")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Serializa datos JSON-LD escapando caracteres HTML críticos (<, >, &)
 * para prevenir cualquier inyección XSS en bloques <script type="application/ld+json">.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

/**
 * Escapa caracteres HTML especiales para prevenir XSS en plantillas HTML impresas.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Neutraliza fórmulas CSV (=, +, -, @, tab, CR) para prevenir CWE-1236 al abrir en Excel.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "").replace(/"/g, '""');
  if (/^\s*[=+\-@]|^[\t\r\n]/.test(str)) {
    return `"'${str}"`;
  }
  return `"${str}"`;
}

/**
 * Formatea una fecha en zona horaria America/Lima (DD/MM/YYYY) de forma determinística
 * entre SSR (Node UTC) y navegador cliente para evitar errores de hidratación React #418.
 */
export function formatLimaDate(dateInput: Date | string = new Date()): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/**
 * Recorta descripciones largas (y remueve sufijos repetitivos de palabras clave) a <= maxLen chars.
 */
export function truncateMetaDescription(text: string | null | undefined, maxLen = 158): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}
