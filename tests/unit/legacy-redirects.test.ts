import { describe, expect, it } from "vitest";
import { resolveLegacyRedirect } from "@/lib/legacy-redirects";

describe("resolveLegacyRedirect (301 WordPress / WooCommerce)", () => {
  it("redirige sitemaps y feeds de WordPress al sitemap y home", () => {
    expect(resolveLegacyRedirect("/wp-sitemap.xml")).toBe("/sitemap.xml");
    expect(resolveLegacyRedirect("/sitemap_index.xml")).toBe("/sitemap.xml");
    expect(resolveLegacyRedirect("/wp-sitemap-posts-post-1.xml")).toBe("/sitemap.xml");
    expect(resolveLegacyRedirect("/wp-sitemap-taxonomies-product_cat-1.xml")).toBe("/sitemap.xml");
    expect(resolveLegacyRedirect("/feed/")).toBe("/");
    expect(resolveLegacyRedirect("/arreglos-florales-lima/feed/")).toBe(
      "/categoria/arreglos-florales",
    );
    expect(resolveLegacyRedirect("/author/floresadmin/")).toBe("/nosotros");
    expect(resolveLegacyRedirect("/llm.txt")).toBe("/llms.txt");
  });

  it("redirige categorías WooCommerce y WordPress hacia las categorías actuales", () => {
    const cases: Array<[string, string]> = [
      [
        "/producto-categoria/arreglos-con-rosas-lima-surco-miraflores/",
        "/categoria/arreglos-florales",
      ],
      ["/producto-categoria/arreglos-con-rosas/", "/categoria/arreglos-florales"],
      ["/arreglos-florales-lima/", "/categoria/arreglos-florales"],
      ["/producto-categoria/arreglos-de-tulipanes-miraflores-surco-lima/", "/categoria/tulipanes"],
      ["/producto-categoria/arreglos-florales/bonsais/", "/categoria/arreglos-florales"],
      ["/category/bonsais/", "/categoria/arreglos-florales"],
      [
        "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/cruces-funebres-miraflores-lima/",
        "/categoria/defuncion/cruces",
      ],
      [
        "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/lagrimas-con-pedestal-lima-surco-miraflores/",
        "/categoria/defuncion/lagrima-pedestal",
      ],
      [
        "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/lagrimas-de-piso-velorio-surco-lima/",
        "/categoria/defuncion/lagrimas",
      ],
      [
        "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/mantos-funebres-lince-velatorio-rebagliati/",
        "/categoria/defuncion",
      ],
      [
        "/producto-categoria/arreglos-funebres-coronas-lima-surco-miraflores/",
        "/categoria/defuncion",
      ],
      [
        "/producto-categoria/defuncion/coronas-funebres-miraflores-lima/",
        "/categoria/defuncion/coronas-funebres",
      ],
      ["/producto-categoria/flores-amarillas/", "/categoria/primaverales"],
      ["/category/flores-amarillas/", "/categoria/primaverales"],
      ["/producto-categoria/ocasion/amor-y-aniversario/", "/categoria/ocasion/amor-aniversario"],
      ["/producto-categoria/ocasion/arreglos-de-cumpleanos/", "/categoria/ocasion/cumpleanos"],
      ["/producto-categoria/ocasion/cumpleanos/", "/categoria/ocasion/cumpleanos"],
      ["/producto-categoria/ocasion/nacimientos/", "/categoria/nacimientos"],
      ["/producto-categoria/ofertas-flores-surco-miraflores-lima/", "/categoria/ofertas"],
      ["/category/ofertas/", "/categoria/ofertas"],
      ["/ofertas-de-productos/", "/categoria/ofertas"],
      [
        "/producto-categoria/orquideas-toda-ocasion-delivery-gratis-barranco-miraflores/",
        "/categoria/orquideas",
      ],
      ["/category/dia-de-la-madre/", "/catalogo"],
      ["/tag/dia-de-la-madre/", "/catalogo"],
      ["/tag/san-valentin/", "/categoria/ocasion/amor-aniversario"],
      ["/tag/roses/", "/categoria/arreglos-florales"],
      ["/tag/celebration/", "/catalogo"],
      ["/tag/flowers/", "/catalogo"],
      ["/tag/wedding/", "/catalogo"],
      ["/tag/decorating/", "/recuerdos"],
      ["/tag/home/", "/recuerdos"],
      ["/tag/idea/", "/recuerdos"],
      ["/tag/ideas/", "/recuerdos"],
      ["/tag/media/", "/recuerdos"],
      ["/tag/outdoor/", "/recuerdos"],
      ["/category/noticias/", "/recuerdos"],
      ["/category/uncategorized/", "/catalogo"],
    ];

    for (const [legacy, expected] of cases) {
      expect(resolveLegacyRedirect(legacy), legacy).toBe(expected);
    }
  });

  it("redirige páginas institucionales, tienda, paginación blog y catch-alls", () => {
    const cases: Array<[string, string]> = [
      ["/tienda-de-flores/", "/catalogo"],
      ["/tienda/", "/catalogo"],
      ["/shop/", "/catalogo"],
      ["/cart/", "/catalogo"],
      ["/carrito/", "/catalogo"],
      ["/carrito-de-compras/", "/catalogo"],
      ["/finalizar-compra/", "/checkout"],
      ["/wishlist/", "/catalogo"],
      ["/my-account/", "/catalogo"],
      ["/mi-cuenta/", "/catalogo"],
      ["/galeria-de-fotos/", "/recuerdos"],
      ["/blog-floreria-miraflores/", "/recuerdos"],
      ["/blog-floreria-miraflores/page/2/", "/recuerdos"],
      ["/politica-de-reembolso/", "/cambios-y-devoluciones"],
      ["/garantia-y-servicio/", "/cambios-y-devoluciones"],
      ["/terminos-y-condiciones/", "/terminos"],
      ["/libro-de-reclamacion/", "/libro-de-reclamaciones"],
      ["/formas-de-pago/", "/checkout"],
      ["/transferencias/", "/checkout"],
      ["/contactenos/", "/nosotros"],
      ["/atencion-al-cliente/", "/nosotros"],
      ["/booking/", "/nosotros"],
      ["/producto-categoria/cualquier-otra/", "/catalogo"],
      ["/categoria-producto/tulipanes/", "/catalogo"],
      ["/product-category/roses/", "/catalogo"],
      ["/category/sin-mapeo/", "/catalogo"],
      ["/etiqueta-producto/regalo/", "/catalogo"],
      ["/product-tag/gift/", "/catalogo"],
      ["/product/ramo-antiguo-123/", "/catalogo"],
      ["/producto/miel-rosa/", "/producto/miel-rosa"],
      ["/nosotros/", "/nosotros"],
      ["/checkout/", "/checkout"],
    ];

    for (const [legacy, expected] of cases) {
      expect(resolveLegacyRedirect(legacy), legacy).toBe(expected);
    }
  });

  it("redirige todas las 18 entradas del blog WordPress incluyendo el slug codificado con emojis", () => {
    const cases: Array<[string, string]> = [
      [
        "/la-historia-detras-de-san-valentin-origen-y-significado/",
        "/categoria/ocasion/amor-aniversario",
      ],
      ["/por-que-regalar-flores-en-san-valentin/", "/categoria/ocasion/amor-aniversario"],
      [
        "/arreglos-florales-ideales-para-regalar-este-san-valentin-en-miraflores/",
        "/categoria/ocasion/amor-aniversario",
      ],
      [
        "/por-que-comprar-flores-en-floreria-miraflores-este-san-valentin/",
        "/categoria/ocasion/amor-aniversario",
      ],
      ["/por-que-regalar-rosas-rojas-este-san-valentin/", "/categoria/ocasion/amor-aniversario"],
      [
        "/por-que-y-cuando-celebrar-el-dia-de-las-flores-amarillas-en-el-peru/",
        "/categoria/primaverales",
      ],
      [
        "/el-significado-de-las-flores-amarillas-el-regalo-perfecto-para-el-21-de-septiembre/",
        "/categoria/primaverales",
      ],
      ["/nuestras-flores-amarillas-favoritas-para-regalar/", "/categoria/primaverales"],
      [
        "/descubre-por-que-regalar-flores-amarillas-en-miraflores-es-el-secreto-para-un-septiembre-inolvidable/",
        "/categoria/primaverales",
      ],
      [
        "/orquideas-en-miraflores-entrega-gratis-en-menos-de-60-minutos-%f0%9f%8c%b8%e2%9a%a1/",
        "/categoria/orquideas",
      ],
      [
        "/orquideas-en-miraflores-entrega-gratis-en-menos-de-60-minutos-🌸⚡",
        "/categoria/orquideas",
      ],
      ["/11-formas-creativas-de-reutilizar-jarrones/", "/categoria/ocasion/jarrones"],
      ["/origen-del-dia-de-la-madre-en-peru-y-su-conexion-con-las-flores/", "/recuerdos"],
      ["/que-colores-de-rosas-regalar-a-mama-y-que-simboliza-cada-uno/", "/recuerdos"],
      ["/por-que-las-flores-son-el-regalo-mas-emocional-del-mundo/", "/recuerdos"],
      [
        "/la-campana-del-dia-de-la-madre-en-el-rubro-floral-como-se-vive-esta-fecha-en-floreria-miraflores/",
        "/recuerdos",
      ],
      ["/que-significado-tiene-cada-flor-para-mama/", "/recuerdos"],
      ["/como-hacer-una-percha-de-plantas-de-macrame/", "/recuerdos"],
      ["/5-fondos-de-rosas-para-celebrar-todos-los-dias/", "/recuerdos"],
    ];

    for (const [legacy, expected] of cases) {
      expect(resolveLegacyRedirect(legacy), legacy).toBe(expected);
    }
  });

  it("nunca intercepta rutas activas de la tienda ni genera bucles", () => {
    const activePaths = [
      "/",
      "/catalogo",
      "/categoria/ocasion/amor-aniversario",
      "/categoria/tulipanes",
      "/producto/miel-rosa",
      "/producto/ramo-rosas-12345678-1234-1234-1234-1234567890ab",
      "/tag/best_seller",
      "/recuerdos",
      "/recuerdos/evento-1",
      "/nosotros",
      "/checkout",
      "/confirmacion",
      "/resenas",
      "/terminos",
      "/privacidad",
      "/cambios-y-devoluciones",
      "/libro-de-reclamaciones",
      "/admin",
      "/admin/productos",
      "/admin-login",
      "/sitemap.xml",
      "/robots.txt",
      "/api/health",
      "/assets/app-123.js",
      "/fonts/dm-sans-400.woff2",
    ];

    for (const active of activePaths) {
      expect(resolveLegacyRedirect(active), active).toBeNull();
    }
  });
});
