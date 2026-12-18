import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ShoppingBag, Share2, Check } from "lucide-react";
import { toast } from "sonner";
import { useCartStore } from "@/store/cart";
import { getPrecioVigente, getVariantesActivas } from "@/lib/producto-pricing";
import type { ProductoRow, TagRow } from "@/types/database";
import { getProductoSlug } from "@/lib/utils";
import { imagenUrl, imagenSrcSet, onImageThumbError } from "@/lib/image-utils";
import { ResponsiveImage } from "@/components/ResponsiveImage";

import pampas from "@/assets/product-novedad-pampas.webp";
import velvet from "@/assets/product-novedad-velvet.webp";
import aurora from "@/assets/product-novedad-aurora.webp";

// ─── Configuración de zoom y encuadre en fotos de producto del Home ─────────
// Calibrado a 1.10 (+10% zoom base en reposo, ~1.155 en hover):
// da presencia a las flores en la tarjeta 1:1 sin recortar globos altos ni varas de orquídeas.
export const ZOOM_FOTO_HOME = 1.1;
export const OBJECT_POSITION_FOTO_HOME = "center center";

// ─── Fallback cuando no hay datos en Supabase ────────────────────────────────

const FALLBACK_TAG: TagRow = {
  id: "fallback",
  clave: "novedad",
  nombre: "Descubre lo nuevo en tienda",
  descripcion: "Actualizamos esta selección constantemente con las flores más frescas.",
  color_badge: "#2C2420",
  orden: 1,
  activo: true,
  mostrar_en_home: true,
};

const FALLBACK_PRODUCTOS: ProductoRow[] = [
  {
    id: "aurora",
    nombre: "Aurora",
    descripcion: "Rosas durazno y ranúnculos crema",
    precio: 165,
    imagenes: [aurora],
    tags: ["novedad"],
    categoria_id: null,
    activo: true,
    orden: 0,
    created_at: "",
  },
  {
    id: "velvet-box",
    nombre: "Velvet Box",
    descripcion: "Caja redonda con rosas rojas terciopelo",
    precio: 220,
    imagenes: [velvet],
    tags: ["edicion_limitada"],
    categoria_id: null,
    activo: true,
    orden: 1,
    created_at: "",
  },
  {
    id: "pampas-sculpt",
    nombre: "Pampas Sculpt",
    descripcion: "Pampas, palma seca y orquídeas blancas",
    precio: 280,
    imagenes: [pampas],
    tags: ["novedad"],
    categoria_id: null,
    activo: true,
    orden: 2,
    created_at: "",
  },
  {
    id: "luna-blanca",
    nombre: "Luna Blanca",
    descripcion: "Lirios y rosas blancas en florero de vidrio",
    precio: 195,
    imagenes: [aurora],
    tags: ["novedad"],
    categoria_id: null,
    activo: true,
    orden: 3,
    created_at: "",
  },
  {
    id: "sol-radiante",
    nombre: "Sol Radiante",
    descripcion: "Girasoles frescos y follaje silvestre",
    precio: 175,
    imagenes: [velvet],
    tags: ["novedad"],
    categoria_id: null,
    activo: true,
    orden: 4,
    created_at: "",
  },
];

export interface TagSeccion {
  tag: TagRow;
  productos: ProductoRow[];
}

interface Props {
  tagSecciones: TagSeccion[];
  id?: string;
  sinFallback?: boolean;
}

// ─── Subcomponente: Card limpia estilo Lima Floral ──────────────────────────

function ProductCard({ producto }: { producto: ProductoRow }) {
  const imgSrc = producto.imagenes?.[0] ?? "";
  const { agregarItem, abrirCarrito } = useCartStore();
  const [copied, setCopied] = useState(false);
  const [added, setAdded] = useState(false);
  const pricing = getPrecioVigente(producto);
  const variantesActivas = getVariantesActivas(producto);

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    agregarItem({
      id: producto.id,
      nombre: producto.nombre,
      precio: pricing.precioFinal,
      imagen: imgSrc,
      sku: pricing.sku,
      deliveryGratis: pricing.deliveryGratis,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
    abrirCarrito();
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const productSlug = getProductoSlug(producto);
    const shareUrl =
      typeof window !== "undefined" ? `${window.location.origin}/producto/${productSlug}` : "";

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${producto.nombre} | Florería Miraflores`,
          text: `Mira este hermoso arreglo "${producto.nombre}" en Florería Miraflores:`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        toast.error("No se pudo copiar el enlace al portapapeles");
      }
    }
  };

  const thumbUrl = imagenUrl(imgSrc, 480);
  const srcSet = imagenSrcSet(imgSrc);

  return (
    <article className="group flex-shrink-0 w-[72vw] max-w-[290px] sm:max-w-none sm:w-[calc((100vw-32px)/2.6)] md:w-[calc((100vw-32px)/3.2)] lg:w-[calc((100vw-32px)/4.2)] select-none flex flex-col justify-between bg-[#F7F7F7] overflow-hidden transition-all duration-300 hover:shadow-md rounded-lg border border-[#E8DDD0]/50">
      <Link to="/producto/$id" params={{ id: getProductoSlug(producto) }} className="block">
        {/* Imagen en proporción 1:1 cuadrada igual al catálogo */}
        <div className="relative overflow-hidden bg-[#FAF8F5] aspect-square">
          {(pricing.tieneOferta || pricing.deliveryGratis) && (
            <div className="absolute top-2.5 left-2.5 z-10 flex flex-col items-start gap-1">
              {pricing.tieneOferta && (
                <span className="px-2 py-0.5 text-[9px] tracking-wider uppercase font-body font-semibold rounded-xs shadow-xs bg-[#9B4850] text-white">
                  -{pricing.porcentajeDescuento}% OFF
                </span>
              )}
              {pricing.deliveryGratis && (
                <span className="px-2 py-0.5 text-[9px] tracking-wider uppercase font-body font-medium rounded-xs shadow-xs bg-emerald-700 text-white">
                  Envío gratis
                </span>
              )}
            </div>
          )}
          <ResponsiveImage
            url={imgSrc}
            fallbackUrl={imgSrc}
            anchoMiniatura={480}
            anchosMiniatura={[480, 960]}
            sizes="(min-width: 1280px) 280px, (min-width: 1024px) 260px, (min-width: 768px) 30vw, 72vw"
            alt={producto.nombre}
            loading="lazy"
            style={
              {
                "--zoom-base": ZOOM_FOTO_HOME,
                objectPosition: OBJECT_POSITION_FOTO_HOME,
              } as React.CSSProperties
            }
            className="w-full h-full object-cover transition-transform duration-700 ease-out scale-[var(--zoom-base)] group-hover:scale-[calc(var(--zoom-base)*1.05)] will-change-transform"
          />
        </div>

        {/* Información del producto */}
        <div className="bg-[#F7F7F7] px-3.5 pt-3 sm:px-4 sm:pt-3.5 pb-2 text-center">
          <div className="min-h-[2.5rem] sm:min-h-[2.6rem] flex items-center justify-center">
            <h3 className="font-body text-[#222222] text-xs sm:text-[13px] md:text-sm font-normal leading-snug line-clamp-2 group-hover:text-[#666666] transition-colors">
              {producto.nombre}
            </h3>
          </div>
          <div className="mt-1 flex items-baseline justify-center gap-1.5 flex-wrap">
            <p className="font-body text-[#222222] text-xs sm:text-[13px] md:text-sm font-normal">
              S/. {pricing.precioFinal.toFixed(2)} PEN
            </p>
            {pricing.tieneOferta && (
              <span className="font-body text-[11px] text-[#8A7A6E] line-through">
                S/. {pricing.precioOriginal.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </Link>

      {/* Botones de acción rápida: Agregar al carrito y Compartir */}
      <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-1 bg-[#F7F7F7] flex items-center gap-1.5 sm:gap-2 mt-auto">
        {variantesActivas.length > 0 ? (
          <Link
            to="/producto/$id"
            params={{ id: getProductoSlug(producto) }}
            className="flex-1 h-8 sm:h-9 bg-[#2C2420] hover:bg-[#433934] text-white text-[10px] sm:text-[11px] font-body tracking-wider uppercase rounded-xs transition-all duration-200 flex items-center justify-center gap-1.5 font-medium cursor-pointer shadow-xs"
          >
            <span>Ver opciones</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleAddToCart}
            className="flex-1 h-8 sm:h-9 bg-[#2C2420] hover:bg-[#433934] active:scale-[0.98] text-white text-[10px] sm:text-[11px] font-body tracking-wider uppercase rounded-xs transition-all duration-200 flex items-center justify-center gap-1.5 font-medium cursor-pointer shadow-xs"
            title="Agregar al carrito"
          >
            {added ? (
              <>
                <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
                <span>¡Listo!</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Agregar</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={handleShare}
          className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 bg-white hover:bg-[#FAF8F5] active:scale-[0.96] border border-[#E0DCD6] hover:border-[#2C2420] text-[#2C2420] rounded-xs transition-all duration-200 flex items-center justify-center cursor-pointer relative"
          title={copied ? "¡Enlace copiado!" : "Compartir producto"}
          aria-label="Compartir producto"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-[#4E7A43]" strokeWidth={2.5} />
          ) : (
            <Share2 className="w-3.5 h-3.5 text-[#2C2420]" strokeWidth={1.75} />
          )}

          {copied && (
            <span className="absolute -top-7 left-1/2 -translate-x-1/2 bg-[#2C2420] text-white text-[9px] px-1.5 py-0.5 rounded-xs shadow whitespace-nowrap pointer-events-none animate-fadeIn">
              ¡Copiado!
            </span>
          )}
        </button>
      </div>
    </article>
  );
}

// ─── Subcomponente: Sección Slider estilo Lima Floral ────────────────────────

function TagSection({ tag, productos }: TagSeccion) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [currentIdx, setCurrentIdx] = useState(1);
  const total = productos.length;

  const updateCurrentIndex = () => {
    if (!sliderRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = sliderRef.current;
    if (scrollWidth <= clientWidth) {
      setCurrentIdx(1);
      return;
    }
    const maxScroll = scrollWidth - clientWidth;
    const progress = Math.min(1, Math.max(0, scrollLeft / maxScroll));
    const idx = Math.min(total, Math.max(1, Math.round(progress * (total - 1)) + 1));
    setCurrentIdx(idx);
  };

  const handlePrev = () => {
    if (!sliderRef.current) return;
    sliderRef.current.scrollBy({ left: -sliderRef.current.clientWidth * 0.75, behavior: "smooth" });
  };

  const handleNext = () => {
    if (!sliderRef.current) return;
    sliderRef.current.scrollBy({ left: sliderRef.current.clientWidth * 0.75, behavior: "smooth" });
  };

  return (
    <section id={`tag-${tag.clave}`} className="py-6 md:py-8 overflow-hidden">
      {/* Encabezado centrado estéticamente */}
      <div className="max-w-2xl mx-auto text-center px-4 sm:px-6 mb-4 sm:mb-5">
        <h2 className="font-display text-[#1E1E1D] text-2xl sm:text-3xl md:text-[34px] font-light md:font-normal leading-tight tracking-tight">
          {tag.nombre}
        </h2>
        {tag.descripcion && (
          <p className="mt-2 font-body text-[#736B63] text-xs sm:text-sm md:text-[15px] font-light max-w-lg mx-auto leading-relaxed">
            {tag.descripcion}
          </p>
        )}
        <div className="mt-2.5">
          <Link
            to="/tag/$key"
            params={{ key: tag.clave }}
            aria-label={`Ver colección ${tag.nombre} - Reserva tu favorito`}
            className="inline-flex items-center text-xs sm:text-sm text-[#3E3834] hover:text-[#1E1E1D] font-normal transition-colors group/link"
          >
            <span>Reserva tu favorito</span>
            <span className="ml-1 text-[13px] group-hover/link:translate-x-0.5 transition-transform">
              ›
            </span>
          </Link>
        </div>
      </div>

      {/* Slider borde a borde con espaciador final para no solapar el botón flotante */}
      <div className="w-full">
        <div
          ref={sliderRef}
          onScroll={updateCurrentIndex}
          className="flex overflow-x-auto gap-2 pb-3.5 snap-x snap-mandatory scrollbar-none w-full px-4"
        >
          {productos.map((p) => (
            <ProductCard key={p.id} producto={p} />
          ))}
          {/* Espaciador final para margen seguro de WhatsApp al final del scroll */}
          <div className="flex-shrink-0 w-12 sm:w-2" aria-hidden="true" />
        </div>
      </div>

      {/* Controles de paginación y botón "Ver más productos" */}
      <div className="flex flex-col items-center justify-center gap-2.5 mt-3 sm:mt-4">
        {total > 1 && (
          <div className="flex items-center gap-2 text-xs font-body text-[#595753] select-none">
            <button
              onClick={handlePrev}
              aria-label="Anterior"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-[#595753] hover:text-[#1E1E1D] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tracking-widest text-[11px] sm:text-xs">
              {currentIdx} / {total}
            </span>
            <button
              onClick={handleNext}
              aria-label="Siguiente"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-[#595753] hover:text-[#1E1E1D] transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <Link
          to="/tag/$key"
          params={{ key: tag.clave }}
          aria-label={`Ver más productos de ${tag.nombre}`}
          className="inline-flex items-center justify-center px-8 py-2.5 bg-[#2C2420] hover:bg-[#433934] text-white text-[11px] tracking-[0.18em] uppercase font-body font-medium rounded-md transition-colors duration-300 shadow-xs"
        >
          Ver más productos
        </Link>
      </div>
    </section>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export function Novedades({ tagSecciones, id = "novedades", sinFallback = false }: Props) {
  const secciones: TagSeccion[] =
    tagSecciones.length > 0
      ? tagSecciones
      : sinFallback
        ? []
        : [{ tag: FALLBACK_TAG, productos: FALLBACK_PRODUCTOS }];

  const seccionesConProductos = secciones.filter((s) => s.productos.length > 0);

  if (seccionesConProductos.length === 0) return null;

  return (
    <div id={id} className="bg-[#FFFFFF] divide-y divide-[#E8DDD0]/50">
      {seccionesConProductos.map((seccion) => (
        <TagSection key={seccion.tag.id} tag={seccion.tag} productos={seccion.productos} />
      ))}
    </div>
  );
}
