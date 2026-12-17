import { createFileRoute } from "@tanstack/react-router";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { CategoryShowcase } from "@/components/CategoryShowcase";
import { Novedades } from "@/components/Novedades";
import { DeliveryZones } from "@/components/DeliveryZones";
import { Faq } from "@/components/Faq";
import { Footer } from "@/components/Footer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { PopupModal } from "@/components/PopupModal";
import { HomeTestimonios } from "@/components/HomeTestimonios";
import { HomeRecuerdos } from "@/components/HomeRecuerdos";
import type { TagSeccion } from "@/components/Novedades";
import { imagenUrl, imagenSrcSet, revertirMiniatura } from "@/lib/image-utils";
import { safeJsonLd } from "@/lib/utils";

import {
  clearQueryCache,
  getCategorias,
  getConfig,
  getColecciones,
  getBanners,
  getPopup,
  getTags,
  getProductosPorTag,
  getTestimoniosHome,
  getRecuerdosHome,
  getDistritos,
} from "@/lib/queries";

export const Route = createFileRoute("/")({
  staleTime: 30_000, // 30 segundos en cliente para navegar fluido pero reflejar cambios rápidos
  loader: async ({ location }) => {
    if (typeof window !== "undefined" && location.searchStr?.includes("fresh=1")) {
      clearQueryCache();
    }
    // Fetch paralelo — todos los datos del home en una sola ronda
    const [
      categorias,
      config,
      colecciones,
      banners,
      popup,
      tags,
      testimonios,
      recuerdos,
      distritos,
    ] = await Promise.all([
      getCategorias(),
      getConfig().catch(() => null),
      getColecciones().catch(() => []),
      getBanners().catch(() => []),
      getPopup().catch(() => null),
      getTags().catch(() => []),
      getTestimoniosHome().catch(() => []),
      getRecuerdosHome(8).catch(() => []),
      getDistritos().catch(() => []),
    ]);

    // Para cada tag activo, cargar hasta 8 productos para el slider optimizado
    const tagSecciones: TagSeccion[] = [];
    if (tags.length > 0) {
      const resultados = await Promise.all(
        tags.map((tag) => getProductosPorTag(tag.clave, 8).catch(() => [])),
      );
      tags.forEach((tag, i) => {
        tagSecciones.push({ tag, productos: resultados[i] });
      });
    }

    return {
      categorias,
      config,
      colecciones,
      banners,
      popup,
      tagSecciones,
      testimonios,
      recuerdos,
      distritos,
    };
  },

  head: ({ loaderData }) => {
    const firstBanner = loaderData?.banners?.[0];
    const heroDesktopHref = firstBanner?.imagen_url
      ? revertirMiniatura(firstBanner.imagen_url)
      : null;
    const heroMobileHref = firstBanner?.imagen_mobile_url
      ? imagenUrl(firstBanner.imagen_mobile_url)
      : firstBanner?.imagen_url
        ? imagenUrl(firstBanner.imagen_url, 960)
        : null;
    const heroMobileSrcSet =
      firstBanner?.imagen_url && !firstBanner?.imagen_mobile_url
        ? imagenSrcSet(firstBanner.imagen_url, { original: 3840, anchos: [960] })
        : undefined;

    const preloadLinks = [
      ...(heroMobileHref
        ? [
            {
              rel: "preload",
              as: "image",
              media: "(max-width: 767px)",
              href: heroMobileHref,
              ...(heroMobileSrcSet ? { imageSrcSet: heroMobileSrcSet, imageSizes: "100vw" } : {}),
              fetchPriority: "high" as const,
            },
          ]
        : []),
      ...(heroDesktopHref
        ? [
            {
              rel: "preload",
              as: "image",
              media: "(min-width: 768px)",
              href: heroDesktopHref,
              fetchPriority: "high" as const,
            },
          ]
        : []),
    ];

    return {
      meta: [
        { title: "Florería Miraflores | Flores y regalos a domicilio en Lima" },
        {
          name: "description",
          content:
            "Boutique floral en Miraflores, Lima. Ramos, box florales y arreglos únicos con delivery el mismo día en Miraflores, Surco, Barranco, Lince y San Isidro.",
        },
        {
          property: "og:title",
          content: "Florería Miraflores | Flores y regalos a domicilio en Lima",
        },
        {
          property: "og:description",
          content:
            "Flores y regalos a domicilio en Lima. Delivery el mismo día en Miraflores, Surco, Barranco, Lince y San Isidro.",
        },
        { property: "og:type", content: "website" },
        { name: "geo.region", content: "PE-LIM" },
        { name: "geo.placename", content: "Miraflores, Lima" },
        { name: "geo.position", content: "-12.1217;-77.0298" },
        { name: "ICBM", content: "-12.1217, -77.0298" },
      ],
      links: preloadLinks,
    };
  },
  component: HomePage,
});

function HomePage() {
  const {
    categorias,
    config,
    colecciones,
    banners,
    popup,
    tagSecciones,
    testimonios,
    recuerdos,
    distritos,
  } = Route.useLoaderData();

  // Partición de secciones de tags por directriz editorial de Sofía:
  // 1. Franja inicial: Lanzamientos, Más solicitados, Edición limitada, Ofertas especiales y Orquídeas.
  // 2. Franja inferior: "Globos para enamorar", situada específicamente debajo de "Explora nuestras colecciones".
  const TAGS_POST_COLECCIONES = new Set(["globos_para_enamorar"]);

  const seccionesPrincipales = tagSecciones.filter((s) => !TAGS_POST_COLECCIONES.has(s.tag.clave));
  const seccionesPostColecciones = tagSecciones.filter((s) =>
    TAGS_POST_COLECCIONES.has(s.tag.clave),
  );

  const sameAs = [config?.instagram_url, config?.facebook_url, config?.tiktok_url].filter(
    (u): u is string => Boolean(u && u.trim()),
  );

  const floristSchema = {
    "@context": "https://schema.org",
    "@type": "Florist",
    name: "Florería Miraflores",
    image: "https://floreriamiraflores.com/Logo.webp",
    telephone: "+51939777654",
    url: "https://floreriamiraflores.com",
    priceRange: "S/",
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(config?.google_rating && config?.google_reviews_count
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(config.google_rating).toFixed(1),
            reviewCount: Number(config.google_reviews_count),
            bestRating: "5",
            worstRating: "1",
          },
        }
      : {}),
    address: {
      "@type": "PostalAddress",
      addressLocality: "Miraflores",
      addressRegion: "Lima",
      addressCountry: "PE",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: -12.1217,
      longitude: -77.0298,
    },
    areaServed: [
      "Miraflores",
      "San Isidro",
      "Santiago de Surco",
      "Barranco",
      "San Borja",
      "La Molina",
      "Jesús María",
      "Magdalena del Mar",
      "Lince",
      "Lima Metropolitana",
    ],
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
        opens: "08:00",
        closes: "20:00",
      },
    ],
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Marcado estructurado Schema.org Florist & LocalBusiness */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(floristSchema) }}
      />
      {config?.anuncio_barra && <AnnouncementBar config={config} />}
      <Header categorias={categorias} config={config} />
      <main>
        <Hero banners={banners} />
        <section className="w-full bg-[#FAF8F5] border-b border-[#E8DDD0]/70 py-5 sm:py-8 md:py-10 px-4 text-center">
          <div className="max-w-3xl mx-auto space-y-1.5 sm:space-y-2">
            <h1 className="font-display text-[19px] sm:text-3xl md:text-4xl text-[#2C2420] font-normal leading-snug">
              Florería en Miraflores con delivery de flores el mismo día en Lima
            </h1>
            <p className="font-body text-xs sm:text-sm text-[#5C4D42] font-light leading-snug">
              Pedidos antes de las 5:00 p.m. llegan el mismo día.
            </p>
          </div>
        </section>
        <Novedades tagSecciones={seccionesPrincipales} />
        <CategoryShowcase colecciones={colecciones} />
        {seccionesPostColecciones.length > 0 && (
          <Novedades
            tagSecciones={seccionesPostColecciones}
            id="novedades-post-colecciones"
            sinFallback
          />
        )}
        <div className="home-deferred-section">
          <HomeTestimonios testimonios={testimonios} config={config} />
        </div>
        <div className="home-deferred-section">
          <HomeRecuerdos recuerdos={recuerdos} categorias={categorias} distritos={distritos} />
        </div>
        <div className="home-deferred-section">
          <DeliveryZones />
        </div>
        <div className="home-deferred-section">
          <Faq />
        </div>
      </main>
      <div className="home-deferred-section">
        <Footer config={config} />
      </div>
      <WhatsappFab config={config} />
      <PopupModal popup={popup} config={config} />
    </div>
  );
}
