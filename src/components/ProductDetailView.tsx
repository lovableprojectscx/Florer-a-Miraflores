import { useState, useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import {
  ShoppingBag,
  Zap,
  Minus,
  Plus,
  MapPin,
  Share2,
  Check,
  Clock,
  ShieldCheck,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { ProductGrid } from "@/components/ProductGrid";
import { ResponsiveImage } from "@/components/ResponsiveImage";
import { useCartStore } from "@/store/cart";
import { getTagBadgeInfo } from "@/lib/tag-utils";
import { trackGa4AddToCart, trackGa4ViewItem } from "@/lib/ga4";
import { trackMetaViewContent } from "@/lib/meta-pixel";
import { getCountdownCorteLima } from "@/lib/checkout-schema";
import {
  getPrecioVigente,
  getStockDisponible,
  getVariantesActivas,
  isProductoAgotado,
} from "@/lib/producto-pricing";
import { formatProductMarkdown, getProductoSlug } from "@/lib/utils";
import fallbackImg from "@/assets/product-box-romantico.webp";
import type { ProductoRow, CategoriaRow, TagRow, ConfigRow } from "@/types/database";

export interface ProductDetailViewProps {
  product: ProductoRow;
  relacionados: ProductoRow[];
  categorias: CategoriaRow[];
  config: ConfigRow | null;
  subcat?: CategoriaRow | null;
  parentCat?: CategoriaRow | null;
  tags?: TagRow[];
}

export function ProductDetailView({
  product,
  relacionados,
  categorias,
  config,
  subcat,
  parentCat,
  tags,
}: ProductDetailViewProps) {
  const navigate = useNavigate();
  const { agregarItem, abrirCarrito } = useCartStore();

  const [cantidad, setCantidad] = useState(1);
  const [activeImg, setActiveImg] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleCompartir = async () => {
    const shareUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `https://floreriamiraflores.com/producto/${getProductoSlug(product)}`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${product.nombre} | Florería Miraflores`,
          text: `Mira este arreglo floral "${product.nombre}" en Florería Miraflores:`,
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

  const firstTag = product.tags?.[0];
  const badgeInfo = getTagBadgeInfo(tags, firstTag);
  const label = badgeInfo?.label ?? null;
  const color = badgeInfo?.color ?? null;
  const fallbackClass = "bg-[#2C2420] text-white";
  const imagenes = product.imagenes ?? [];
  const variantesActivas = getVariantesActivas(product);
  const [varianteId, setVarianteId] = useState<string | null>(
    variantesActivas.length > 0 ? variantesActivas[0].id : null,
  );
  const pricing = getPrecioVigente(product, varianteId);
  const stockDisponible = getStockDisponible(product);
  const agotado = isProductoAgotado(product);

  const [corteLima, setCorteLima] = useState<{
    aplicaHoy: boolean;
    horas: number;
    minutos: number;
    horaCorteLabel: string;
  } | null>(null);

  useEffect(() => {
    const actualizar = () =>
      setCorteLima(getCountdownCorteLima(new Date(), config?.horarios_config));
    actualizar();
    const interval = setInterval(actualizar, 60_000);
    return () => clearInterval(interval);
  }, [config?.horarios_config]);

  useEffect(() => {
    trackGa4ViewItem({
      item_id: product.id,
      item_name: product.nombre,
      price: Number(pricing.precioFinal),
      item_category: subcat?.nombre ?? parentCat?.nombre,
    });
    trackMetaViewContent({
      id: product.id,
      name: product.nombre,
      price: Number(pricing.precioFinal),
      category: subcat?.nombre ?? parentCat?.nombre,
    });
  }, [product.id, product.nombre, pricing.precioFinal, subcat?.nombre, parentCat?.nombre]);

  const nombreConVariante = pricing.varianteNombre
    ? `${product.nombre} (${pricing.varianteNombre})`
    : product.nombre;

  const handleAgregar = () => {
    if (agotado) return;
    const cantidadFinal = stockDisponible !== null ? Math.min(cantidad, stockDisponible) : cantidad;
    agregarItem({
      id: product.id,
      nombre: nombreConVariante,
      precio: pricing.precioFinal,
      imagen: imagenes[0] ?? "",
      cantidad: cantidadFinal,
      sku: pricing.sku,
      varianteId: pricing.varianteId,
      varianteNombre: pricing.varianteNombre,
      deliveryGratis: pricing.deliveryGratis,
      stock: stockDisponible,
    });
    trackGa4AddToCart({
      item_id: product.id,
      item_name: nombreConVariante,
      price: Number(pricing.precioFinal),
      quantity: cantidadFinal,
      item_category: subcat?.nombre ?? parentCat?.nombre,
    });
    abrirCarrito();
  };

  const handleComprarAhora = () => {
    if (agotado) return;
    const cantidadFinal = stockDisponible !== null ? Math.min(cantidad, stockDisponible) : cantidad;
    agregarItem({
      id: product.id,
      nombre: nombreConVariante,
      precio: pricing.precioFinal,
      imagen: imagenes[0] ?? "",
      cantidad: cantidadFinal,
      sku: pricing.sku,
      varianteId: pricing.varianteId,
      varianteNombre: pricing.varianteNombre,
      deliveryGratis: pricing.deliveryGratis,
      stock: stockDisponible,
    });
    trackGa4AddToCart({
      item_id: product.id,
      item_name: nombreConVariante,
      price: Number(pricing.precioFinal),
      quantity: cantidadFinal,
      item_category: subcat?.nombre ?? parentCat?.nombre,
    });
    navigate({ to: "/checkout" });
  };

  return (
    <div className="min-h-screen bg-[#FDFAF6] pb-20 lg:pb-0">
      <AnnouncementBar config={config} />
      <Header categorias={categorias} config={config} />

      <main className="max-w-[1536px] mx-auto px-5 md:px-12 lg:px-16 pt-8 pb-24 md:py-14">
        {/* Breadcrumb */}
        <nav className="text-[11px] tracking-widest uppercase font-body font-light text-[#5C4D42] mb-8 flex flex-wrap items-center gap-1.5">
          <Link to="/" className="hover:text-[#2C2420] transition-colors">
            Inicio
          </Link>
          {parentCat && (
            <>
              <span>/</span>
              <Link
                to="/categoria/$slug"
                params={{ slug: parentCat.slug }}
                className="hover:text-[#2C2420] transition-colors"
              >
                {parentCat.nombre}
              </Link>
            </>
          )}
          {subcat && parentCat && (
            <>
              <span>/</span>
              <Link
                to="/categoria/$slug/$sub"
                params={{ slug: parentCat.slug, sub: subcat.slug }}
                className="hover:text-[#2C2420] transition-colors"
              >
                {subcat.nombre}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="text-[#2C2420] font-normal">{product.nombre}</span>
        </nav>

        {/* Layout principal con galería sticky en Desktop */}
        <div className="flex flex-col lg:flex-row gap-10 lg:gap-16 items-start">
          {/* Imágenes (Sticky 55%) */}
          <div className="w-full lg:w-[55%] flex flex-col gap-3 lg:sticky lg:top-8">
            <div className="relative overflow-hidden bg-[#FAF8F5] rounded-2xl border border-[#E8DDD0]/50 aspect-square">
              {label && (
                <span
                  className={`absolute top-4 left-4 z-10 px-3 py-1.5 text-[10px] tracking-widest uppercase font-body font-medium rounded-sm shadow-xs ${color ? "text-white" : fallbackClass}`}
                  style={color ? { backgroundColor: color } : undefined}
                >
                  {label}
                </span>
              )}
              {imagenes[activeImg] && (
                <ResponsiveImage
                  url={imagenes[activeImg]}
                  fallbackUrl={imagenes[activeImg] || fallbackImg}
                  anchoMiniatura={960}
                  anchosMiniatura={[480, 960]}
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  alt={product.nombre}
                  fetchPriority="high"
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              )}
            </div>
            {imagenes.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {imagenes.map((img: string, i: number) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    aria-label={`Ver imagen ${i + 1}`}
                    className={`w-20 h-20 flex-shrink-0 overflow-hidden rounded-xl border-2 transition-all cursor-pointer ${
                      activeImg === i
                        ? "border-[#2C2420] shadow-sm"
                        : "border-[#E8DDD0]/70 hover:border-[#2C2420]/50 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <ResponsiveImage
                      url={img}
                      fallbackUrl={img || fallbackImg}
                      anchoMiniatura={480}
                      alt={`${product.nombre} vista ${i + 1}`}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info del producto (45%) */}
          <div className="w-full lg:w-[45%] flex flex-col pt-2">
            {label && (
              <span
                className={`lg:hidden self-start mb-3 px-3 py-1 text-[10px] tracking-widest uppercase font-body font-medium rounded-sm ${color ? "text-white" : fallbackClass}`}
                style={color ? { backgroundColor: color } : undefined}
              >
                {label}
              </span>
            )}

            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-[#2C2420] font-normal leading-tight">
              {product.nombre}
            </h1>
            {pricing.sku && (
              <p className="mt-1.5 font-mono text-xs text-[#8A7A6E] tracking-wider">
                SKU: {pricing.sku}
              </p>
            )}
            <div className="mt-3 flex items-baseline gap-3 flex-wrap">
              <p className="font-body text-2xl sm:text-3xl font-semibold text-[#2C2420]">
                S/. {pricing.precioFinal.toFixed(2)}{" "}
                <span className="text-sm font-normal text-[#5C4D42]">PEN</span>
              </p>
              {pricing.tieneOferta && (
                <>
                  <span className="font-body text-base text-[#8A7A6E] line-through">
                    S/. {pricing.precioOriginal.toFixed(2)}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-body font-semibold uppercase tracking-wider rounded bg-[#9B4850] text-white">
                    -{pricing.porcentajeDescuento}% OFF
                  </span>
                </>
              )}
              {pricing.deliveryGratis && (
                <span className="px-2.5 py-0.5 text-[11px] font-body font-medium uppercase tracking-wider rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Envío gratis
                </span>
              )}
            </div>

            {variantesActivas.length > 0 && (
              <div className="mt-5">
                <p className="font-body text-xs tracking-[0.16em] uppercase text-[#5C4D42] mb-2.5 font-medium">
                  Presentación / Variante
                </p>
                <div className="flex flex-wrap gap-2">
                  {variantesActivas.map((v) => {
                    const selected = varianteId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVarianteId(v.id)}
                        className={`px-3.5 py-2 rounded-lg border font-body text-xs transition-colors cursor-pointer ${
                          selected
                            ? "bg-[#2C2420] text-white border-[#2C2420]"
                            : "bg-white text-[#2C2420] border-[#E8DDD0] hover:border-[#2C2420]"
                        }`}
                      >
                        <span className="font-medium">{v.nombre}</span>
                        <span className={`ml-1.5 ${selected ? "text-white/80" : "text-[#8A7A6E]"}`}>
                          S/ {Number(v.precio).toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="my-6 border-t border-[#E8DDD0]/80" />

            {product.descripcion && (
              <div className="font-body font-light text-sm sm:text-base text-[#2C2420]/85 leading-relaxed">
                <ReactMarkdown
                  components={{
                    p: ({ children }) => (
                      <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>
                    ),
                    ul: ({ children }) => (
                      <ul className="list-disc pl-5 space-y-1.5 my-3 marker:text-[#C4956A]">
                        {children}
                      </ul>
                    ),
                    ol: ({ children }) => (
                      <ol className="list-decimal pl-5 space-y-1.5 my-3 marker:text-[#C4956A]">
                        {children}
                      </ol>
                    ),
                    li: ({ children }) => <li className="pl-1 leading-relaxed">{children}</li>,
                    strong: ({ children }) => (
                      <strong className="font-semibold text-[#2C2420]">{children}</strong>
                    ),
                    em: ({ children }) => <em className="italic text-[#5C5046]">{children}</em>,
                    h3: ({ children }) => (
                      <h3 className="font-display font-medium text-base text-[#2C2420] mt-4 mb-2">
                        {children}
                      </h3>
                    ),
                    h4: ({ children }) => (
                      <h4 className="font-display font-medium text-sm text-[#2C2420] mt-3 mb-1.5">
                        {children}
                      </h4>
                    ),
                  }}
                >
                  {formatProductMarkdown(product.descripcion)}
                </ReactMarkdown>
              </div>
            )}

            {/* Selector de cantidad / Estado de stock */}
            {agotado ? (
              <div className="mt-8 p-4 bg-red-50 border border-red-200 rounded-lg">
                <p className="font-body text-xs tracking-[0.16em] uppercase text-red-700 font-semibold">
                  Producto agotado
                </p>
                <p className="font-body text-xs text-red-800/80 mt-1">
                  Actualmente no contamos con unidades disponibles de este artículo. Contáctanos por
                  WhatsApp si deseas consultar opciones similares.
                </p>
              </div>
            ) : (
              <div className="mt-8">
                <div className="flex items-center justify-between mb-3">
                  <p className="font-body text-xs tracking-[0.16em] uppercase text-[#5C4D42] font-medium">
                    Cantidad
                  </p>
                  {stockDisponible !== null && (
                    <span
                      className={`font-body text-xs font-medium ${
                        stockDisponible <= 5 ? "text-[#9B4850]" : "text-[#8A7A6E]"
                      }`}
                    >
                      {stockDisponible === 1
                        ? "¡Última unidad disponible!"
                        : stockDisponible <= 5
                          ? `Últimas ${stockDisponible} unidades`
                          : `${stockDisponible} disponibles`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setCantidad((q) => Math.max(1, q - 1))}
                    aria-label="Reducir cantidad"
                    className="w-10 h-10 flex items-center justify-center border border-[#E8DDD0] text-[#2C2420] hover:bg-[#FAF8F5] transition-colors rounded-lg cursor-pointer"
                  >
                    <Minus className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                  <span className="font-body text-base font-medium w-8 text-center text-[#2C2420]">
                    {cantidad}
                  </span>
                  <button
                    onClick={() =>
                      setCantidad((q) =>
                        stockDisponible !== null ? Math.min(stockDisponible, q + 1) : q + 1,
                      )
                    }
                    disabled={stockDisponible !== null && cantidad >= stockDisponible}
                    aria-label="Aumentar cantidad"
                    className="w-10 h-10 flex items-center justify-center border border-[#E8DDD0] text-[#2C2420] hover:bg-[#FAF8F5] disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-lg cursor-pointer"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            )}

            {/* Urgencia real: corte 5:00 p.m. hora Lima */}
            {corteLima && (
              <div className="mt-6 flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#C4956A]/40">
                <Clock className="h-4 w-4 text-[#A34E55] shrink-0" strokeWidth={1.75} />
                <p className="font-body text-xs text-[#2C2420]">
                  {corteLima.aplicaHoy ? (
                    <>
                      Pide en las próximas{" "}
                      <strong>
                        {corteLima.horas > 0 ? `${corteLima.horas}h ` : ""}
                        {corteLima.minutos}m
                      </strong>{" "}
                      y recíbelo <strong>HOY</strong> en Lima (corte {corteLima.horaCorteLabel}).
                    </>
                  ) : (
                    <>
                      Pedidos recibidos ahora se entregan desde el{" "}
                      <strong>próximo día disponible</strong> en Lima.
                    </>
                  )}
                </p>
              </div>
            )}

            {/* Botones de acción */}
            <div className="mt-5 flex flex-col gap-3">
              <button
                onClick={handleAgregar}
                disabled={agotado}
                className="flex items-center justify-center gap-2 w-full h-14 bg-[#2C2420] hover:bg-[#1A1A1A] disabled:bg-[#E8DDD0] disabled:text-[#8A7A6E] disabled:cursor-not-allowed text-white text-[11px] sm:text-xs tracking-widest uppercase font-body font-medium rounded-md shadow-sm transition-all duration-300 cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
                {agotado ? "Agotado" : "Agregar al carrito"}
              </button>
              <div className="flex gap-3">
                <button
                  onClick={handleComprarAhora}
                  disabled={agotado}
                  className="flex-1 flex items-center justify-center gap-2 h-14 border border-[#2C2420] text-[#2C2420] hover:bg-[#FAF8F5] disabled:border-[#E8DDD0] disabled:text-[#8A7A6E] disabled:cursor-not-allowed text-[11px] sm:text-xs tracking-widest uppercase font-body font-medium rounded-md transition-all duration-300 cursor-pointer"
                >
                  <Zap className="h-4 w-4" strokeWidth={1.5} />
                  {agotado ? "No disponible" : "Comprar ahora"}
                </button>
                <button
                  type="button"
                  onClick={handleCompartir}
                  aria-label="Compartir producto"
                  title={copied ? "¡Enlace copiado!" : "Compartir producto"}
                  className="h-14 px-4 sm:px-5 shrink-0 flex items-center justify-center gap-2 border border-[#E8DDD0] hover:border-[#2C2420] text-[#2C2420] bg-white hover:bg-[#FAF8F5] text-[11px] tracking-widest uppercase font-body font-medium rounded-md transition-all duration-300 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-[#4E7A43]" strokeWidth={2} />
                      <span className="hidden sm:inline">¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" strokeWidth={1.5} />
                      <span className="hidden sm:inline">Compartir</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Bloque de confianza, reseñas y métodos de pago */}
            <div className="mt-5 p-4 bg-white border border-[#E8DDD0]/80 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-body text-[#2C2420]">
                {config?.google_rating && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Star className="h-3.5 w-3.5 fill-[#C4956A] text-[#C4956A]" />
                    {Number(config.google_rating).toFixed(1)} en Google
                    {config.google_reviews_count ? ` (${config.google_reviews_count} reseñas)` : ""}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[#5C4D42]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#4E7A43]" />
                  Flores frescas del día · Tarjeta dedicatoria gratis
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E8DDD0]/60">
                {["Visa", "Mastercard", "Amex", "Yape", "Plin"].map((metodo) => (
                  <span
                    key={metodo}
                    className="px-2 py-0.5 text-[10px] font-body font-medium tracking-wide uppercase bg-[#FAF8F5] text-[#5C4D42] border border-[#E8DDD0] rounded"
                  >
                    {metodo}
                  </span>
                ))}
              </div>
            </div>

            {/* Tarjeta informativa de delivery */}
            <div className="mt-8 p-5 bg-[#FAF8F5] border border-[#E8DDD0]/80 rounded-xl flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-full bg-white border border-[#E8DDD0] flex items-center justify-center shrink-0 shadow-xs">
                <MapPin className="h-4 w-4 text-[#2C2420]" strokeWidth={1.5} />
              </div>
              <div>
                <p className="font-body font-medium text-xs sm:text-sm text-[#2C2420]">
                  Delivery el mismo día en Lima y Callao
                </p>
                <p className="font-body font-light text-xs text-[#5C4D42] mt-0.5 leading-relaxed">
                  Miraflores, San Isidro, Surco, Barranco, Lince y más distritos. Elige tu fecha y
                  rango horario en el checkout.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Productos relacionados */}
        {relacionados.length > 0 && (
          <section className="mt-20 md:mt-28 border-t border-[#E8DDD0] pt-14">
            <div className="mb-10">
              <p className="font-body text-xs tracking-[0.2em] uppercase text-[#5C4D42] mb-2 font-normal">
                — También te puede interesar
              </p>
              <h2 className="font-display text-3xl md:text-4xl text-[#2C2420] font-normal">
                Arreglos relacionados
              </h2>
            </div>
            <ProductGrid products={relacionados} />
          </section>
        )}
      </main>

      <Footer config={config} />
      <WhatsappFab config={config} className="bottom-24 sm:bottom-24 lg:bottom-6" />

      {/* Barra sticky de compra rápida en móvil y tablet (< lg) */}
      <div
        data-testid="sticky-buy-bar"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xs border-t border-[#E8DDD0] px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-body text-[10px] uppercase tracking-wider text-[#5C4D42] truncate">
              {nombreConVariante}
            </p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <p className="font-body text-base font-semibold text-[#2C2420]">
                S/ {(pricing.precioFinal * cantidad).toFixed(2)}{" "}
                <span className="text-[10px] font-normal text-[#5C4D42]">PEN</span>
              </p>
              {pricing.tieneOferta && (
                <span className="font-body text-xs text-[#8A7A6E] line-through">
                  S/ {(pricing.precioOriginal * cantidad).toFixed(2)}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleComprarAhora}
            disabled={agotado}
            className="shrink-0 h-11 px-5 bg-[#2C2420] hover:bg-[#1A1A1A] disabled:bg-[#E8DDD0] disabled:text-[#8A7A6E] disabled:cursor-not-allowed text-white text-[11px] tracking-widest uppercase font-body font-medium rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" strokeWidth={1.75} />
            {agotado ? "Agotado" : "Comprar ahora"}
          </button>
        </div>
      </div>
    </div>
  );
}
