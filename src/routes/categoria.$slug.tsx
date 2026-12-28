import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  Outlet,
  useMatches,
} from "@tanstack/react-router";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { ProductGrid } from "@/components/ProductGrid";
import { ProductFiltersBar, useProductFilters } from "@/components/ProductFilters";
import { CategoryDescription } from "@/components/CategoryDescription";
import {
  clearQueryCache,
  getCategoriaPorSlug,
  getCategorias,
  getConfig,
  getProductosPorCategorias,
} from "@/lib/queries";
import { buildCategoriaMetaDescription, normalizarSlugCategoria } from "@/lib/categorias-utils";
import { safeJsonLd } from "@/lib/utils";
import { imagenUrl, onImageThumbError } from "@/lib/image-utils";
import { buildWhatsappContactoUrl } from "@/lib/whatsapp-pedido";
import type { CategoriaRow, ProductoRow } from "@/types/database";

export const Route = createFileRoute("/categoria/$slug")({
  staleTime: 30_000, // 30 segundos de frescura en cliente
  loader: async ({ params, location }) => {
    if (location.searchStr?.includes("fresh=1")) {
      clearQueryCache();
    }
    const normSlug = normalizarSlugCategoria(params.slug);
    const [cat, categorias, config] = await Promise.all([
      getCategoriaPorSlug(normSlug),
      getCategorias(),
      getConfig().catch(() => null),
    ]);
    if (!cat) throw notFound();

    // Si la categoría tiene un padre activo o el slug de la URL no es el canónico, redirigir
    if (cat.parent_id) {
      const padre = categorias.find((c) => c.id === cat.parent_id);
      if (padre) {
        throw redirect({
          to: "/categoria/$slug/$sub",
          params: { slug: padre.slug, sub: cat.slug },
          statusCode: 301,
        });
      }
    } else if (params.slug !== cat.slug) {
      throw redirect({
        to: "/categoria/$slug",
        params: { slug: cat.slug },
        statusCode: 301,
      });
    }

    // Cargamos tanto productos directos como los de sus subcategorías
    const allIds = [cat.id, ...cat.hijas.map((h) => h.id)];
    const productos: ProductoRow[] = await getProductosPorCategorias(allIds).catch(() => []);

    return { cat, categorias, config, productos };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [] };
    const isDefuncionSinProductos =
      loaderData.cat.slug === "defuncion" && loaderData.productos.length === 0;

    const title = `${loaderData.cat.nombre} | Florería Miraflores`;
    const description = buildCategoriaMetaDescription(
      loaderData.cat.nombre,
      loaderData.cat.descripcion,
    );

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        ...(isDefuncionSinProductos ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-4xl mb-4 text-[#2C2420]">Categoría no encontrada</h1>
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
  component: CategoriaPage,
});

function CategoriaPage() {
  const { cat, categorias, config, productos } = Route.useLoaderData();
  const matches = useMatches();
  const hasChild = matches.some((m) => m.routeId === "/categoria/$slug/$sub");

  // Filtros de precio y orden (caso B: categoría sin subcategorías)
  const { filtrados, orden, setOrden, rango, setRango } = useProductFilters(productos);

  if (hasChild) return <Outlet />;

  const idsVisibles = new Set(categorias.map((c: CategoriaRow) => c.id));
  const hijasVisibles = cat.hijas.filter((h: CategoriaRow) => idsVisibles.has(h.id));
  const hermanas = categorias.filter((c: CategoriaRow) => !c.parent_id && c.slug !== cat.slug);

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
    ],
  };

  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: cat.nombre,
    url: `https://floreriamiraflores.com/categoria/${cat.slug}`,
    description: buildCategoriaMetaDescription(cat.nombre, cat.descripcion),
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
      {config && <AnnouncementBar config={config} />}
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
          <span className="text-[#2C2420]">{cat.nombre}</span>
          <span className="text-rose-accent font-italic-serif lowercase tracking-normal text-xs md:text-sm">
            — colección
          </span>
        </nav>

        {/* Grilla de productos con filtros siempre disponible */}
        {productos && productos.length > 0 ? (
          <section>
            <ProductFiltersBar
              titulo={cat.nombre}
              total={filtrados.length}
              orden={orden}
              onOrdenChange={setOrden}
              rango={rango}
              onRangoChange={setRango}
            />

            <CategoryDescription descripcion={cat.descripcion} className="-mt-2" />

            {hijasVisibles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-6 -mt-2">
                <span className="text-[11px] tracking-widest uppercase font-body font-light text-[#8A7A6E] mr-1">
                  Subcategorías:
                </span>
                {hijasVisibles.map((sub: CategoriaRow) => (
                  <Link
                    key={sub.id}
                    to="/categoria/$slug/$sub"
                    params={{ slug: cat.slug, sub: sub.slug }}
                    className="px-3 py-1 rounded-full border border-[#E8DDD0] bg-white text-xs text-[#2C2420] hover:border-[#2C2420] hover:bg-[#F5EFE6]/50 transition-colors"
                  >
                    {sub.nombre}
                  </Link>
                ))}
              </div>
            )}

            {filtrados.length > 0 ? (
              <ProductGrid products={filtrados} tamanoLote={24} />
            ) : (
              <p className="font-body font-light text-sm text-[#8A7A6E] py-8 text-center">
                No hay productos en ese rango de precio.
              </p>
            )}

            {/* Subcategorías como tarjetas visuales al final */}
            {hijasVisibles.length > 0 && (
              <section className="mt-16 border-t border-[#E8DDD0] pt-10">
                <h2 className="font-display text-xl sm:text-2xl text-[#2C2420] mb-5">
                  Variedades y Subcategorías
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                  {hijasVisibles.map((sub: CategoriaRow) => (
                    <Link
                      key={sub.id}
                      to="/categoria/$slug/$sub"
                      params={{ slug: cat.slug, sub: sub.slug }}
                      className="group relative overflow-hidden bg-ivory-soft rounded-xl aspect-[16/10] flex items-end p-4 md:p-5 border border-[#E8DDD0] hover:border-[#C4956A] transition-all hover:shadow-md"
                    >
                      {sub.imagen_url && (
                        <img
                          src={imagenUrl(sub.imagen_url, 480)}
                          alt={sub.nombre}
                          loading="lazy"
                          onError={(e) => {
                            if (e.currentTarget.dataset.fallbackTried === "true") {
                              e.currentTarget.style.display = "none";
                              return;
                            }
                            onImageThumbError(e, sub.imagen_url);
                          }}
                          className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-65 group-hover:scale-105 transition-all duration-500"
                        />
                      )}
                      <div className="relative z-10">
                        <h3 className="font-display text-base md:text-xl text-[#2C2420] leading-tight drop-shadow-xs">
                          {sub.nombre}
                        </h3>
                        <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] tracking-widest uppercase font-body font-light text-[#5C4D42] group-hover:text-[#2C2420] transition-colors">
                          Ver colección <span aria-hidden>→</span>
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </section>
        ) : (
          <div>
            <h1 className="font-display text-2xl sm:text-[26px] md:text-[32px] lg:text-[34px] text-[#2C2420] leading-tight mb-6">
              {cat.nombre}
            </h1>
            <CategoryDescription descripcion={cat.descripcion} />
            {hijasVisibles.length > 0 ? (
              <section className="mb-12">
                <h2 className="font-display text-xl sm:text-2xl text-[#2C2420] mb-5">
                  Variedades y Subcategorías
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                  {hijasVisibles.map((sub: CategoriaRow) => (
                    <Link
                      key={sub.id}
                      to="/categoria/$slug/$sub"
                      params={{ slug: cat.slug, sub: sub.slug }}
                      className="group relative overflow-hidden bg-ivory-soft rounded-xl aspect-[16/10] flex items-end p-4 md:p-5 border border-[#E8DDD0] hover:border-[#C4956A] transition-all hover:shadow-md"
                    >
                      {sub.imagen_url && (
                        <img
                          src={imagenUrl(sub.imagen_url, 480)}
                          alt={sub.nombre}
                          loading="lazy"
                          onError={(e) => {
                            if (e.currentTarget.dataset.fallbackTried === "true") {
                              e.currentTarget.style.display = "none";
                              return;
                            }
                            onImageThumbError(e, sub.imagen_url);
                          }}
                          className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-65 group-hover:scale-105 transition-all duration-500"
                        />
                      )}
                      <div className="relative z-10">
                        <h3 className="font-display text-base md:text-xl text-[#2C2420] leading-tight drop-shadow-xs">
                          {sub.nombre}
                        </h3>
                        <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] tracking-widest uppercase font-body font-light text-[#5C4D42] group-hover:text-[#2C2420] transition-colors">
                          Ver colección <span aria-hidden>→</span>
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ) : (
              <section className="border border-[#E8DDD0] p-8 md:p-12 bg-[#F5EFE6]/40 text-center">
                <p className="font-italic-serif text-rose-accent mb-2">— próximamente</p>
                <p className="font-body font-light text-[#2C2420]/75">
                  Estamos preparando la colección. Mientras tanto, consulta por WhatsApp.
                </p>
                <a
                  href={buildWhatsappContactoUrl(
                    config?.whatsapp,
                    config?.whatsapp_mensaje_contacto,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 inline-block h-12 px-8 bg-[#2C2420] text-white text-[11px] tracking-widest uppercase font-body font-light leading-[3rem]"
                >
                  Consultar
                </a>
              </section>
            )}
          </div>
        )}

        {hermanas.length > 0 && (
          <section className="mt-16 md:mt-24 border-t border-[#E8DDD0] pt-10">
            <p className="text-[11px] tracking-widest uppercase font-body font-light text-[#8A7A6E] mb-4">
              Otras colecciones
            </p>
            <div className="flex flex-wrap gap-2">
              {hermanas.map((c: CategoriaRow) => (
                <Link
                  key={c.id}
                  to="/categoria/$slug"
                  params={{ slug: c.slug }}
                  className="px-4 py-2 border border-[#E8DDD0] text-xs tracking-widest uppercase font-body font-light text-[#2C2420] hover:bg-[#2C2420] hover:text-white transition-colors"
                >
                  {c.nombre}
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
