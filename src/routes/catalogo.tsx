import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { ProductGrid } from "@/components/ProductGrid";
import { FilterSelect, ProductFiltersBar, useProductFilters } from "@/components/ProductFilters";
import { clearQueryCache, getCategorias, getConfig, getProductosActivos } from "@/lib/queries";
import { buildWhatsappContactoUrl } from "@/lib/whatsapp-pedido";
import type { CategoriaRow, ProductoRow } from "@/types/database";

function normalizarTextoBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const Route = createFileRoute("/catalogo")({
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" && search.q.trim() ? search.q.trim() : undefined,
  }),
  staleTime: 30_000, // 30 segundos de frescura en cliente
  loader: async ({ location }) => {
    if (typeof window !== "undefined" && location.searchStr?.includes("fresh=1")) {
      clearQueryCache();
    }
    const [productos, categorias, config] = await Promise.all([
      getProductosActivos().catch(() => []),
      getCategorias(),
      getConfig().catch(() => null),
    ]);
    return { productos, categorias, config };
  },
  head: () => {
    const title = "Catálogo | Florería Miraflores";
    const description =
      "Explora el catálogo completo de Florería Miraflores. Filtra por categoría, ocasión y precio. Delivery en Miraflores, Surco, Barranco, Lince y San Isidro.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  errorComponent: ({ reset }) => (
    <div className="min-h-screen bg-[#FDFAF6] flex flex-col items-center justify-center p-8 text-center">
      <h1 className="font-display text-3xl mb-2 text-[#2C2420]">
        No pudimos cargar el catálogo en este momento
      </h1>
      <p className="font-body text-sm text-[#5C4D42] max-w-md mb-6">
        Ocurrió un inconveniente temporal de conexión. Puedes reintentar o escribirnos por WhatsApp.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="px-6 py-2.5 bg-[#2C2420] text-white text-xs uppercase tracking-widest font-body rounded-md hover:bg-[#1A1513] transition-colors cursor-pointer"
        >
          Reintentar
        </button>
        <a
          href={buildWhatsappContactoUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="px-6 py-2.5 border border-[#2C2420]/25 bg-white text-[#2C2420] text-xs uppercase tracking-widest font-body rounded-md hover:bg-[#F5EFE6] transition-colors"
        >
          Escribir por WhatsApp
        </a>
      </div>
    </div>
  ),
  component: CatalogoPage,
});

function CatalogoPage() {
  const { productos, categorias, config } = Route.useLoaderData();
  const { q: queryParam } = Route.useSearch();
  const queryNorm = normalizarTextoBusqueda(queryParam ?? "");

  // Mapa id -> nombre de categoría para incluir categoría en la búsqueda textual
  const categoriaNombrePorId = useMemo(
    () => new Map(categorias.map((c: CategoriaRow) => [c.id, c.nombre])),
    [categorias],
  );

  // Categorías padre (colecciones) y subcategorías de "Ocasión"
  const padres = categorias.filter((c: CategoriaRow) => !c.parent_id);
  const ocasionPadre = padres.find((c: CategoriaRow) => c.slug === "ocasion");
  const ocasiones = ocasionPadre
    ? categorias.filter((c: CategoriaRow) => c.parent_id === ocasionPadre.id)
    : [];

  const [catFiltro, setCatFiltro] = useState("todas");
  const [ocasionFiltro, setOcasionFiltro] = useState("todas");
  const [subFiltro, setSubFiltro] = useState("todas");

  // Subcategorías de la categoría padre seleccionada (si aplica)
  const subcategorias = useMemo(() => {
    if (catFiltro === "todas") return [];
    return categorias.filter((c: CategoriaRow) => c.parent_id === catFiltro && c.activo);
  }, [catFiltro, categorias]);

  // Filtro por búsqueda textual (?q=), categoría y subcategoría
  const porCategoria = useMemo(() => {
    let out = productos;

    if (queryNorm) {
      out = out.filter((p: ProductoRow) => {
        const catNombre = p.categoria_id ? (categoriaNombrePorId.get(p.categoria_id) ?? "") : "";
        const haystack = normalizarTextoBusqueda(`${p.nombre} ${p.descripcion ?? ""} ${catNombre}`);
        return haystack.includes(queryNorm);
      });
    }

    if (catFiltro !== "todas") {
      if (subFiltro !== "todas") {
        out = out.filter((p: ProductoRow) => p.categoria_id === subFiltro);
      } else {
        const idsValidos = new Set([
          catFiltro,
          ...categorias
            .filter((c: CategoriaRow) => c.parent_id === catFiltro)
            .map((c: CategoriaRow) => c.id),
        ]);
        out = out.filter((p: ProductoRow) => p.categoria_id && idsValidos.has(p.categoria_id));
      }
    } else if (ocasionFiltro !== "todas") {
      out = out.filter((p: ProductoRow) => p.categoria_id === ocasionFiltro);
    }

    return out;
  }, [productos, categorias, categoriaNombrePorId, queryNorm, catFiltro, subFiltro, ocasionFiltro]);

  const { filtrados, orden, setOrden, rango, setRango } = useProductFilters(porCategoria);

  return (
    <div className="min-h-screen bg-[#FDFAF6]">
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
          <span aria-hidden className="text-[#5C4D42]/60">
            /
          </span>
          <span className="text-[#2C2420]">Catálogo</span>
          <span className="text-rose-accent font-italic-serif lowercase tracking-normal text-xs md:text-sm">
            — toda la colección
          </span>
        </nav>

        {/* Franja compacta: Título + Filtros */}
        <ProductFiltersBar
          titulo="Catálogo"
          total={filtrados.length}
          orden={orden}
          onOrdenChange={setOrden}
          rango={rango}
          onRangoChange={setRango}
        >
          <FilterSelect
            label="Categoría"
            value={catFiltro}
            onChange={(v) => {
              setCatFiltro(v);
              setSubFiltro("todas");
              if (v !== "todas" && v !== ocasionPadre?.id) setOcasionFiltro("todas");
            }}
            options={[
              { value: "todas", label: "Todas las categorías" },
              ...padres.map((c: CategoriaRow) => ({ value: c.id, label: c.nombre })),
            ]}
          />

          {subcategorias.length > 0 ? (
            <FilterSelect
              label="Subcategoría"
              value={subFiltro}
              onChange={setSubFiltro}
              options={[
                { value: "todas", label: "Todas las opciones" },
                ...subcategorias.map((c: CategoriaRow) => ({ value: c.id, label: c.nombre })),
              ]}
            />
          ) : ocasiones.length > 0 && catFiltro === "todas" ? (
            <FilterSelect
              label="Ocasión"
              value={ocasionFiltro}
              onChange={(v) => {
                setOcasionFiltro(v);
              }}
              options={[
                { value: "todas", label: "Todas las ocasiones" },
                ...ocasiones.map((c: CategoriaRow) => ({ value: c.id, label: c.nombre })),
              ]}
            />
          ) : null}
        </ProductFiltersBar>

        {/* Indicador de búsqueda activa (?q=) */}
        {queryParam && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E8DDD0] bg-white px-4 py-2.5 text-xs font-body text-[#2C2420]">
            <span>
              Resultados para <strong>“{queryParam}”</strong> ({filtrados.length})
            </span>
            <Link
              to="/catalogo"
              className="text-[11px] uppercase tracking-widest text-[#8A7A6E] underline underline-offset-4 hover:text-[#2C2420]"
            >
              Limpiar búsqueda
            </Link>
          </div>
        )}

        {/* Grid de productos */}
        {filtrados.length > 0 ? (
          <ProductGrid products={filtrados} tamanoLote={24} />
        ) : (
          <section className="border border-[#E8DDD0] p-8 md:p-16 bg-[#F5EFE6]/40 text-center">
            <p className="font-italic-serif text-rose-accent mb-2">— sin resultados</p>
            <p className="font-body font-light text-[#2C2420]/75 max-w-md mx-auto">
              {queryParam
                ? `No encontramos arreglos para “${queryParam}”. Prueba con otro nombre o flor, o consulta por un diseño personalizado.`
                : "No encontramos productos con esos filtros. Prueba con otra combinación o escríbenos para una pieza personalizada."}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {queryParam ? (
                <Link
                  to="/catalogo"
                  className="inline-block h-12 px-8 border border-[#2C2420] text-[#2C2420] text-[11px] tracking-widest uppercase font-body font-medium leading-[3rem] hover:bg-[#2C2420] hover:text-white transition-colors"
                >
                  Ver todo el catálogo
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCatFiltro("todas");
                    setOcasionFiltro("todas");
                    setSubFiltro("todas");
                  }}
                  className="inline-block h-12 px-8 border border-[#2C2420] text-[#2C2420] text-[11px] tracking-widest uppercase font-body font-medium hover:bg-[#2C2420] hover:text-white transition-colors cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
              <a
                href={buildWhatsappContactoUrl(config?.whatsapp, config?.whatsapp_mensaje_contacto)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block h-12 px-8 bg-[#2C2420] text-white text-[11px] tracking-widest uppercase font-body font-light leading-[3rem]"
              >
                Consultar por WhatsApp
              </a>
            </div>
          </section>
        )}
      </main>

      <Footer config={config} />
      <WhatsappFab config={config} />
    </div>
  );
}
