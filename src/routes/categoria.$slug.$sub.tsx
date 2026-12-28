import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { ProductGrid } from "@/components/ProductGrid";
import { ProductFiltersBar, useProductFilters } from "@/components/ProductFilters";
import { CategoryDescription } from "@/components/CategoryDescription";
import {
  getCategoriaPorSlug,
  getCategorias,
  getConfig,
  getProductosPorCategoria,
  getTodasCategoriasActivas,
} from "@/lib/queries";
import {
  buildCategoriaMetaDescription,
  resolverRedireccionSubcategoria,
} from "@/lib/categorias-utils";
import { safeJsonLd } from "@/lib/utils";
import { buildWhatsappContactoUrl } from "@/lib/whatsapp-pedido";
import type { CategoriaRow } from "@/types/database";

export const Route = createFileRoute("/categoria/$slug/$sub")({
  loader: async ({ params }) => {
    const [cat, categorias, config] = await Promise.all([
      getCategoriaPorSlug(params.slug),
      getCategorias(),
      getConfig().catch(() => null),
    ]);

    // Buscar la subcategoría hija por slug
    const subcat = cat?.hijas.find((h) => h.slug === params.sub);
    if (!cat || !subcat) {
      const todasActivas = await getTodasCategoriasActivas().catch(() => []);
      const target = resolverRedireccionSubcategoria(params.slug, params.sub, todasActivas);
      if (target) {
        if (target.to === "/categoria/$slug") {
          throw redirect({ to: "/categoria/$slug", params: target.params, statusCode: 301 });
        }
        throw redirect({ to: "/categoria/$slug/$sub", params: target.params, statusCode: 301 });
      }
      throw notFound();
    }

    // Traer productos de esta subcategoría
    const productos = await getProductosPorCategoria(subcat.id);

    return { cat, subcat, categorias, config, productos };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [] };
    const isEmpty = loaderData.productos.length === 0;
    const title = `${loaderData.subcat.nombre} — ${loaderData.cat.nombre} | Florería Miraflores`;
    const description = buildCategoriaMetaDescription(
      loaderData.subcat.nombre,
      loaderData.subcat.descripcion,
      loaderData.cat.nombre,
    );
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        ...(isEmpty ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-4xl mb-4 text-[#2C2420]">No encontrado</h1>
      <Link to="/" className="text-[#C4956A] underline">
        Volver al inicio
      </Link>
    </div>
  ),
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-3xl mb-2 text-[#2C2420]">Algo salió mal</h1>
      <p className="text-[#8A7A6E]">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  ),
  component: SubPage,
});

function SubPage() {
  const { cat, subcat, categorias, config, productos } = Route.useLoaderData();

  // Filtros de precio y orden
  const { filtrados, orden, setOrden, rango, setRango } = useProductFilters(productos);

  // Otras hijas visibles (con ≥1 producto activo) de la misma categoría padre
  const idsVisibles = new Set(categorias.map((c: CategoriaRow) => c.id));
  const otrasSubs = cat.hijas.filter(
    (s: CategoriaRow) => s.slug !== subcat.slug && idsVisibles.has(s.id),
  );

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: "https://floreriamiraflores.com/" },
      {
        "@type": "ListItem",
        position: 2,
        name: cat.nombre,
        item: `https://floreriamiraflores.com/categoria/${cat.slug}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: subcat.nombre,
        item: `https://floreriamiraflores.com/categoria/${cat.slug}/${subcat.slug}`,
      },
    ],
  };

  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${subcat.nombre} — ${cat.nombre}`,
    url: `https://floreriamiraflores.com/categoria/${cat.slug}/${subcat.slug}`,
    description: buildCategoriaMetaDescription(subcat.nombre, subcat.descripcion, cat.nombre),
  };

  return (
    <div className="min-h-screen bg-[#FDFAF6]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(collectionSchema) }}
      />
      <AnnouncementBar config={config} />
      <Header categorias={categorias} config={config} />

      <main className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-12 pt-4 md:pt-6 pb-12 md:pb-16">
        {/* Ruta + Eyebrow en una línea */}
        <nav
          aria-label="Ruta de navegación"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tracking-widest uppercase font-body font-light text-[#5C4D42] mb-2 md:mb-3"
        >
          <Link to="/" className="hover:text-[#2C2420] transition-colors">
            Inicio
          </Link>
          <span aria-hidden className="text-[#8A7A6E]/60">
            /
          </span>
          <Link
            to="/categoria/$slug"
            params={{ slug: cat.slug }}
            className="hover:text-[#2C2420] transition-colors"
          >
            {cat.nombre}
          </Link>
          <span aria-hidden className="text-[#8A7A6E]/60">
            /
          </span>
          <span className="text-[#2C2420]">{subcat.nombre}</span>
          <span className="text-rose-accent font-italic-serif lowercase tracking-normal text-xs md:text-sm">
            — {cat.nombre.toLowerCase()}
          </span>
        </nav>

        {/* Filtros + grid de productos */}
        {productos.length > 0 ? (
          <>
            <ProductFiltersBar
              titulo={subcat.nombre}
              total={filtrados.length}
              orden={orden}
              onOrdenChange={setOrden}
              rango={rango}
              onRangoChange={setRango}
            />
            <CategoryDescription descripcion={subcat.descripcion} className="-mt-2" />
            {filtrados.length > 0 ? (
              <ProductGrid products={filtrados} tamanoLote={24} />
            ) : (
              <p className="font-body font-light text-sm text-[#8A7A6E] py-8 text-center">
                No hay productos en ese rango de precio.
              </p>
            )}
          </>
        ) : (
          <div>
            <h1 className="font-display text-2xl sm:text-[26px] md:text-[32px] lg:text-[34px] text-[#2C2420] leading-tight mb-4">
              {subcat.nombre}
            </h1>
            <CategoryDescription descripcion={subcat.descripcion} />
            <section className="border border-[#E8DDD0] p-8 md:p-16 bg-[#F5EFE6]/40 text-center">
              <p className="font-italic-serif text-rose-accent mb-2">— próximamente</p>
              <p className="font-body font-light text-[#2C2420]/75 max-w-md mx-auto">
                Pronto cargaremos los arreglos de esta subcategoría. Si deseas una pieza
                personalizada, escríbenos.
              </p>
              <a
                href={buildWhatsappContactoUrl(config?.whatsapp, config?.whatsapp_mensaje_contacto)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-block h-12 px-8 bg-[#2C2420] text-white text-[11px] tracking-widest uppercase font-body font-light leading-[3rem]"
              >
                Consultar por WhatsApp
              </a>
            </section>
          </div>
        )}

        {/* Otras subcategorías */}
        {otrasSubs.length > 0 && (
          <section className="mt-16 border-t border-[#E8DDD0] pt-10">
            <p className="text-[11px] tracking-widest uppercase font-body font-light text-[#8A7A6E] mb-4">
              Más en {cat.nombre}
            </p>
            <div className="flex flex-wrap gap-2">
              {otrasSubs.map((s: CategoriaRow) => (
                <Link
                  key={s.id}
                  to="/categoria/$slug/$sub"
                  params={{ slug: cat.slug, sub: s.slug }}
                  className="px-4 py-2 border border-[#E8DDD0] text-xs tracking-widest uppercase font-body font-light text-[#2C2420] hover:bg-[#2C2420] hover:text-white transition-colors"
                >
                  {s.nombre}
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer config={config} />
      <WhatsappFab config={config} />
    </div>
  );
}
