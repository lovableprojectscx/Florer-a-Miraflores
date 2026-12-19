import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { ProductDetailView } from "@/components/ProductDetailView";
import {
  getProductoPorParam,
  getProductosRelacionados,
  getCategorias,
  getConfig,
  getTags,
} from "@/lib/queries";
import type { CategoriaRow, ProductoRow } from "@/types/database";
import { getProductoSlug, stripMarkdown, safeJsonLd, truncateMetaDescription } from "@/lib/utils";
import { imagenUrl } from "@/lib/image-utils";

// ─── Loader & Route ────────────────────────────────────────────────────────────

export const Route = createFileRoute("/producto/$id")({
  staleTime: 120_000, // 2 minutos de frescura en cliente: evita re-fetch masivo en navegación interna
  loader: async ({ params }) => {
    const [product, categorias, config, tags] = await Promise.all([
      getProductoPorParam(params.id),
      getCategorias(),
      getConfig().catch(() => null),
      getTags().catch(() => []),
    ]);

    if (!product) throw notFound();

    // Redirección canónica 301 hacia el slug limpio (ej. /producto/miel-rosa)
    // Mantiene 100% de compatibilidad con URLs antiguas /producto/nombre-<uuid> o /producto/<uuid>
    const canonicalId = getProductoSlug(product);
    if (params.id !== canonicalId) {
      throw redirect({
        to: "/producto/$id",
        params: { id: canonicalId },
        statusCode: 301,
      });
    }

    // Productos relacionados — misma categoría, excluir el actual (limitado a 4 en SQL)
    let relacionados: ProductoRow[] = [];
    if (product.categoria_id) {
      try {
        relacionados = await getProductosRelacionados(product.categoria_id, product.id, 4);
      } catch {
        relacionados = [];
      }
    }

    // Breadcrumb: encontrar categoría padre y subcategoría
    const subcat = product.categoria_id
      ? categorias.find((c: CategoriaRow) => c.id === product.categoria_id)
      : null;
    const parentCat = subcat?.parent_id
      ? categorias.find((c: CategoriaRow) => c.id === subcat.parent_id)
      : null;

    return { product, relacionados, categorias, config, subcat, parentCat, tags };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [] };
    const desc = truncateMetaDescription(
      stripMarkdown(loaderData.product.descripcion) || loaderData.product.nombre,
      158,
    );
    const title = `${loaderData.product.nombre} | Florería Miraflores`;
    const rawImg = loaderData.product.imagenes?.[0];
    const img = rawImg ? imagenUrl(rawImg, 960) : "https://floreriamiraflores.com/og-share.jpg";
    const imgType = img.endsWith(".webp") ? "image/webp" : "image/jpeg";
    const imgDims = rawImg
      ? [
          { property: "og:image:width", content: "960" },
          { property: "og:image:height", content: "960" },
        ]
      : [
          { property: "og:image:width", content: "1200" },
          { property: "og:image:height", content: "630" },
        ];
    const canonicalUrl = `https://floreriamiraflores.com/producto/${getProductoSlug(loaderData.product)}`;

    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:image", content: img },
        { property: "og:image:secure_url", content: img },
        { property: "og:image:type", content: imgType },
        ...imgDims,
        { property: "og:image:alt", content: loaderData.product.nombre },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: desc },
        { name: "twitter:image", content: img },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
    };
  },
  notFoundComponent: () => (
    <div className="min-h-screen bg-[#FDFAF6] flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-4xl mb-3 text-[#2C2420]">Producto no encontrado</h1>
      <p className="font-body font-light text-sm text-[#5C4D42] mb-6 max-w-md">
        Este arreglo ya no está disponible o cambió de enlace. Explora nuestras colecciones activas.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link
          to="/catalogo"
          className="px-6 py-3 bg-[#2C2420] text-white text-xs uppercase tracking-widest font-body rounded-md hover:bg-[#1A1513] transition-colors"
        >
          Ver catálogo
        </Link>
        <Link
          to="/"
          className="text-xs uppercase tracking-widest font-body text-[#5C4D42] underline underline-offset-4 hover:text-[#2C2420]"
        >
          Volver al inicio
        </Link>
      </div>
    </div>
  ),
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-3xl mb-2 text-[#2C2420]">Algo salió mal</h1>
      <p className="text-[#8A7A6E]">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  ),
  component: ProductPage,
});

// ─── Página ───────────────────────────────────────────────────────────────────

function ProductPage() {
  const data = Route.useLoaderData();
  const { product, subcat, parentCat } = data;
  const canonicalUrl = `https://floreriamiraflores.com/producto/${getProductoSlug(product)}`;

  const breadcrumbItems: Array<{ "@type": string; position: number; name: string; item: string }> =
    [{ "@type": "ListItem", position: 1, name: "Inicio", item: "https://floreriamiraflores.com/" }];
  if (parentCat && subcat) {
    breadcrumbItems.push(
      {
        "@type": "ListItem",
        position: 2,
        name: parentCat.nombre,
        item: `https://floreriamiraflores.com/categoria/${parentCat.slug}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: subcat.nombre,
        item: `https://floreriamiraflores.com/categoria/${parentCat.slug}/${subcat.slug}`,
      },
      { "@type": "ListItem", position: 4, name: product.nombre, item: canonicalUrl },
    );
  } else if (subcat) {
    breadcrumbItems.push(
      {
        "@type": "ListItem",
        position: 2,
        name: subcat.nombre,
        item: `https://floreriamiraflores.com/categoria/${subcat.slug}`,
      },
      { "@type": "ListItem", position: 3, name: product.nombre, item: canonicalUrl },
    );
  } else {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 2,
      name: product.nombre,
      item: canonicalUrl,
    });
  }

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems,
  };

  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.nombre,
    image:
      product.imagenes && product.imagenes.length > 0
        ? product.imagenes.map((u) => imagenUrl(u, 960))
        : undefined,
    description: stripMarkdown(product.descripcion) || product.nombre,
    sku: product.id,
    brand: {
      "@type": "Brand",
      name: "Florería Miraflores",
    },
    category: subcat?.nombre ?? "Flores y Regalos",
    offers: {
      "@type": "Offer",
      priceCurrency: "PEN",
      price: Number(
        product.precio_oferta && product.precio_oferta > 0 && product.precio_oferta < product.precio
          ? product.precio_oferta
          : product.precio,
      ).toFixed(2),
      availability:
        product.activo !== false && (product.stock == null || Number(product.stock) > 0)
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      url: canonicalUrl,
      seller: {
        "@type": "Florist",
        name: "Florería Miraflores",
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "PE",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 1,
        merchantReturnLink: "https://floreriamiraflores.com/cambios-y-devoluciones",
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbSchema) }}
      />
      <ProductDetailView {...data} />
    </>
  );
}
