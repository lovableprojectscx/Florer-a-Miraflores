/**
 * Resuelve redirecciones permanentes (301) desde URLs históricas de WordPress / WooCommerce
 * (https://floreriamiraflores.com/) hacia las rutas canónicas actuales en TanStack Start.
 *
 * Reglas de seguridad:
 * - Nunca intercepta rutas activas de la tienda (/producto/*-<uuid>, /admin*, /api/*, /assets/*, /sitemap.xml).
 * - Nunca genera bucles (si el destino coincide con el pathname original, retorna null).
 */

const EXACT_LEGACY_REDIRECTS: Record<string, string> = {
  // Sitemaps de WordPress / Yoast / RankMath -> sitemap unificado
  "/wp-sitemap.xml": "/sitemap.xml",
  "/sitemap_index.xml": "/sitemap.xml",
  "/sitemap-index.xml": "/sitemap.xml",

  // Categorías WooCommerce y WP heredadas
  "/producto-categoria/arreglos-con-rosas-lima-surco-miraflores": "/categoria/arreglos-florales",
  "/producto-categoria/arreglos-con-rosas": "/categoria/arreglos-florales",
  "/arreglos-florales-lima": "/categoria/arreglos-florales",
  "/producto-categoria/arreglos-de-tulipanes-miraflores-surco-lima": "/categoria/tulipanes",
  "/producto-categoria/arreglos-florales/bonsais": "/categoria/arreglos-florales",
  "/category/bonsais": "/categoria/arreglos-florales",
  "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/cruces-funebres-miraflores-lima":
    "/categoria/defuncion/cruces",
  "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/lagrimas-con-pedestal-lima-surco-miraflores":
    "/categoria/defuncion/lagrima-pedestal",
  "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/lagrimas-de-piso-velorio-surco-lima":
    "/categoria/defuncion/lagrimas",
  "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/mantos-funebres-lince-velatorio-rebagliati":
    "/categoria/defuncion",
  "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores": "/categoria/defuncion",
  "/producto-categoria/defuncion/coronas-funebres-miraflores-lima":
    "/categoria/defuncion/coronas-funebres",
  "/producto-categoria/flores-amarillas": "/categoria/primaverales",
  "/category/flores-amarillas": "/categoria/primaverales",
  "/producto-categoria/ocasion/amor-y-aniversario": "/categoria/ocasion/amor-aniversario",
  "/producto-categoria/ocasion/arreglos-de-cumpleanos": "/categoria/ocasion/cumpleanos",
  "/producto-categoria/ocasion/cumpleanos": "/categoria/ocasion/cumpleanos",
  "/producto-categoria/ocasion/nacimientos": "/categoria/nacimientos",
  "/producto-categoria/ofertas-flores-surco-miraflores-lima": "/categoria/ofertas",
  "/category/ofertas": "/categoria/ofertas",
  "/ofertas-de-productos": "/categoria/ofertas",
  "/producto-categoria/orquideas-toda-ocasion-delivery-gratis-barranco-miraflores":
    "/categoria/orquideas",
  "/category/dia-de-la-madre": "/catalogo",
  "/tag/dia-de-la-madre": "/catalogo",
  "/tag/san-valentin": "/categoria/ocasion/amor-aniversario",
  "/tag/roses": "/categoria/arreglos-florales",
  "/tag/celebration": "/catalogo",
  "/tag/flowers": "/catalogo",
  "/tag/wedding": "/catalogo",
  "/tag/decorating": "/recuerdos",
  "/tag/home": "/recuerdos",
  "/tag/idea": "/recuerdos",
  "/tag/ideas": "/recuerdos",
  "/tag/media": "/recuerdos",
  "/tag/outdoor": "/recuerdos",
  "/category/noticias": "/recuerdos",
  "/category/uncategorized": "/catalogo",

  // Páginas institucionales, tienda y WooCommerce (wp-sitemap-posts-page-1.xml)
  "/tienda-de-flores": "/catalogo",
  "/tienda": "/catalogo",
  "/shop": "/catalogo",
  "/cart": "/catalogo",
  "/carrito": "/catalogo",
  "/carrito-de-compras": "/catalogo",
  "/finalizar-compra": "/checkout",
  "/wishlist": "/catalogo",
  "/my-account": "/catalogo",
  "/mi-cuenta": "/catalogo",
  "/galeria-de-fotos": "/recuerdos",
  "/blog-floreria-miraflores": "/recuerdos",
  "/politica-de-reembolso": "/cambios-y-devoluciones",
  "/garantia-y-servicio": "/cambios-y-devoluciones",
  "/terminos-y-condiciones": "/terminos",
  "/libro-de-reclamacion": "/libro-de-reclamaciones",
  "/formas-de-pago": "/checkout",
  "/transferencias": "/checkout",
  "/contactenos": "/nosotros",
  "/atencion-al-cliente": "/nosotros",
  "/booking": "/nosotros",

  // Entradas indexadas del blog de WordPress (wp-sitemap-posts-post-1.xml)
  "/la-historia-detras-de-san-valentin-origen-y-significado": "/categoria/ocasion/amor-aniversario",
  "/por-que-regalar-flores-en-san-valentin": "/categoria/ocasion/amor-aniversario",
  "/arreglos-florales-ideales-para-regalar-este-san-valentin-en-miraflores":
    "/categoria/ocasion/amor-aniversario",
  "/por-que-comprar-flores-en-floreria-miraflores-este-san-valentin":
    "/categoria/ocasion/amor-aniversario",
  "/por-que-regalar-rosas-rojas-este-san-valentin": "/categoria/ocasion/amor-aniversario",

  "/por-que-y-cuando-celebrar-el-dia-de-las-flores-amarillas-en-el-peru": "/categoria/primaverales",
  "/el-significado-de-las-flores-amarillas-el-regalo-perfecto-para-el-21-de-septiembre":
    "/categoria/primaverales",
  "/nuestras-flores-amarillas-favoritas-para-regalar": "/categoria/primaverales",
  "/descubre-por-que-regalar-flores-amarillas-en-miraflores-es-el-secreto-para-un-septiembre-inolvidable":
    "/categoria/primaverales",

  "/orquideas-en-miraflores-entrega-gratis-en-menos-de-60-minutos-🌸⚡": "/categoria/orquideas",
  "/11-formas-creativas-de-reutilizar-jarrones": "/categoria/ocasion/jarrones",

  "/origen-del-dia-de-la-madre-en-peru-y-su-conexion-con-las-flores": "/recuerdos",
  "/que-colores-de-rosas-regalar-a-mama-y-que-simboliza-cada-uno": "/recuerdos",
  "/por-que-las-flores-son-el-regalo-mas-emocional-del-mundo": "/recuerdos",
  "/la-campana-del-dia-de-la-madre-en-el-rubro-floral-como-se-vive-esta-fecha-en-floreria-miraflores":
    "/recuerdos",
  "/que-significado-tiene-cada-flor-para-mama": "/recuerdos",
  "/como-hacer-una-percha-de-plantas-de-macrame": "/recuerdos",
  "/5-fondos-de-rosas-para-celebrar-todos-los-dias": "/recuerdos",
};

const CANONICAL_NO_TRAILING_SLASH_PATHS = new Set([
  "/nosotros",
  "/checkout",
  "/catalogo",
  "/recuerdos",
  "/resenas",
  "/terminos",
  "/privacidad",
  "/cambios-y-devoluciones",
  "/libro-de-reclamaciones",
]);

const SKIP_PREFIXES = ["/assets/", "/api/", "/fonts/", "/_build/", "/admin"];

const STATIC_EXT_RE =
  /\.(?:webp|avif|png|jpe?g|gif|svg|ico|css|m?js|woff2?|ttf|eot|json|txt|map|pdf|mp4|webm)$/i;

const UUID_PRODUCT_PATH_RE =
  /^\/producto\/.+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeDecodePathname(rawPathname: string): string {
  try {
    return decodeURIComponent(rawPathname);
  } catch {
    return rawPathname;
  }
}

function stripTrailingSlash(pathname: string): string {
  if (pathname.length <= 1) return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

/**
 * Devuelve la ruta destino canónica para una URL antigua o `null` si no aplica redirección.
 */
export function resolveLegacyRedirect(rawPathname: string): string | null {
  if (!rawPathname || rawPathname === "/") return null;

  const decoded = safeDecodePathname(rawPathname);
  const lower = decoded.toLowerCase();

  if (lower === "/sitemap.xml") return null;
  if (lower === "/llm.txt") return "/llms.txt";

  if (SKIP_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(prefix))) {
    return null;
  }

  const normalized = stripTrailingSlash(lower);

  if (normalized === "/wp-sitemap.xml" || /^\/wp-sitemap-[^/]+\.xml$/.test(normalized)) {
    return "/sitemap.xml";
  }

  if (STATIC_EXT_RE.test(lower) && !normalized.endsWith(".xml")) {
    return null;
  }

  const exactMatch = EXACT_LEGACY_REDIRECTS[normalized];
  if (exactMatch && exactMatch !== rawPathname) {
    return exactMatch;
  }

  if (/^\/blog-floreria-miraflores\/page\/\d+$/.test(normalized)) {
    return "/recuerdos";
  }

  if (normalized === "/feed" || normalized === "/comments/feed") {
    return "/";
  }

  if (/^\/.+\/feed(\/[^/]*)?$/.test(normalized)) {
    const withoutFeed = stripTrailingSlash(normalized.replace(/\/feed(\/[^/]*)?$/, ""));
    return EXACT_LEGACY_REDIRECTS[withoutFeed] ?? "/";
  }

  if (/^\/author(\/.*)?$/.test(normalized)) {
    return "/nosotros";
  }

  if (
    normalized.startsWith("/producto-categoria/") ||
    normalized.startsWith("/categoria-producto/") ||
    normalized.startsWith("/product-category/") ||
    normalized.startsWith("/category/") ||
    normalized.startsWith("/product/") ||
    normalized.startsWith("/etiqueta-producto/") ||
    normalized.startsWith("/product-tag/")
  ) {
    return "/catalogo";
  }

  // URLs antiguas de WooCommerce bajo /producto/<slug> (sin UUID moderno)
  if (normalized.startsWith("/producto/") && !UUID_PRODUCT_PATH_RE.test(normalized)) {
    return "/catalogo";
  }

  if (rawPathname.endsWith("/") && CANONICAL_NO_TRAILING_SLASH_PATHS.has(normalized)) {
    return normalized;
  }

  return null;
}
