# Requisitos Funcionales — Florería Miraflores

Especificación formal de requisitos, derivada de las peticiones del `CLAUDE.md` (secciones 6, 7, 8, 9, 13, 14), cotización aprobada y solicitudes de mejora continua e iteración del cliente. Cada requisito cuenta con ID, prioridad, estado verificado en código y fuente, para emplearse como **matriz de trazabilidad** en el análisis del sistema.

Última revisión: 2026-11-08

**Leyenda de estado:** ✅ Implementado · ⚠️ Parcial / En auditoría · ❌ Pendiente · 🔄 Modificado / Retirado por cliente  
**Prioridad:** Alta (bloquea entrega) · Media · Baja

---

## 1. Catálogo y navegación

| ID      | Requisito                                                                                                                                                                                                                                                                                                                    | Prioridad | Estado | Fuente                               |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ | ------------------------------------ |
| RF-001  | El catálogo muestra productos con imagen, nombre, precio y badge de tag                                                                                                                                                                                                                                                      | Alta      | ✅     | CLAUDE §9, §7                        |
| RF-002  | Imágenes de producto en alta calidad optimizadas en WebP (Supabase Storage)                                                                                                                                                                                                                                                  | Alta      | ✅     | Cotización 3.1                       |
| RF-003  | Navegación por categoría padre → subcategorías → productos                                                                                                                                                                                                                                                                   | Alta      | ✅     | CLAUDE §5, §8                        |
| RF-003a | Navegación híbrida padre/hijos: `/categoria/:slug` muestra chips interactivos de subcategorías y la grilla unificada con todos los productos de sus hijas                                                                                                                                                                    | Alta      | ✅     | Solicitud Cliente (v1.3.0)           |
| RF-003b | Normalización y resolución de alias de categorías y subcategorías (`categorias-utils.ts`): `/categoria/amor`, `/categoria/aniversario` y `/categoria/san-valentin` resuelven a `/categoria/ocasion/amor-aniversario` sin 404, redirigiendo rutas padre con `parent_id` automáticamente a su ruta jerárquica canónica | Alta      | ✅     | Auditoría Sofía / Incidencia Amor    |
| RF-003c | Reorganización y Reconexión Semántica de Categorías y Subcategorías: Desacoplamiento de "Centros de mesa" y "Floreros" de la categoría `Ocasión` (reubicados bajo `Arreglos Florales`); promoción de `Ramos` (61 prods) y `Arreglos Premium` (54 prods) como categorías Padre principales; y purga de categorías vacías obsoletas | Alta      | ✅     | Auditoría Taxonomía / Solicitud Jack |
| RF-003d | Preservación de URLs y Redirecciones Canónicas para Categorías Promovidas/Movidas: `/categoria/arreglos-florales/ramos` redirige automáticamente a `/categoria/ramos`, y `/categoria/ocasion/centros-de-mesa` a `/categoria/arreglos-florales/centros-de-mesa` sin errores 404 | Alta      | ✅     | Auditoría Taxonomía / SEO            |
| RF-004  | Categorías sin subcategoría (Arreglos Premium, Ofertas) muestran productos directo                                                                                                                                                                                                                                           | Media     | ✅     | CLAUDE §7                            |
| RF-005  | Nav desktop con dropdown de subcategorías y mobile con acordeón                                                                                                                                                                                                                                                              | Media     | ✅     | CLAUDE §8                            |
| RF-005a | Header con desplazamiento natural (scroll no estático / `relative`) que sube y se oculta con el scroll                                                                                                                                                                                                                       | Media     | ✅     | Solicitud Cliente (v1.4.0)           |
| RF-005b | Menú de navegación principal enfocado exclusivamente en categorías florales e Inicio (retiro de accesos a Catálogo, Nosotros y Preguntas de la cabecera)                                                                                                                                                                     | Media     | ✅     | Solicitud Cliente (v1.4.1)           |
| RF-005c | Jerarquía Limpia en Header sin Saturación: Despliegue de categorías botánicas y de ocasión en orden armónico prioritario (Ocasión, Arreglos Florales, Ramos, Arreglos Premium, Nacimientos, Tulipanes, Primaverales, Condolencias, Complementos, Corporativos) | Alta      | ✅     | Auditoría Taxonomía / UX             |
| RF-006  | Filtro por rango de precio y búsqueda en listados                                                                                                                                                                                                                                                                            | Media     | ✅     | Cotización 3.1                       |
| RF-006a | Subfiltro interactivo de subcategorías en catálogo `/catalogo` al filtrar por una categoría padre                                                                                                                                                                                                                            | Media     | ✅     | Solicitud Cliente (v1.3.0)           |
| RF-007  | Ordenamiento de productos (más recientes, recomendados, precio asc/desc)                                                                                                                                                                                                                                                     | Media     | ✅     | Cotización 3.1                       |
| RF-008  | Listado de productos por tag (novedad, oferta, edición limitada, más vendido)                                                                                                                                                                                                                                                | Media     | ✅     | CLAUDE §7                            |
| RF-009  | Página de catálogo completo `/catalogo`                                                                                                                                                                                                                                                                                      | Media     | ✅     | — (implementado)                     |
| RF-009a | Paginación incremental "Ver más" en cliente por lotes de 24 productos (`use-ver-mas.ts`) en catálogo, categoría, subcategoría y tag (con indicador accesible `aria-live="polite"` y traslado de foco a la primera tarjeta nueva)                                                                                             | Alta      | ✅     | Solicitud Cliente (v1.7.0 / Fase 04) |
| RF-009b | Proporción unificada 1:1 (`aspect-square`) en catálogo: tarjetas de producto en grilla `grid-cols-2 md:grid-cols-3 xl:grid-cols-4`, fotos cuadradas 1:1 concordantes con la norma de marca (`PROMPT-MAESTRO-FOTOS.md`), nombre hasta 2 líneas en móvil (`line-clamp-2`), `decoding="async"`, `sizes` y placeholder explícito | Alta      | ✅     | Solicitud Cliente (Fase 06-C)        |
| RF-009c | Concordancia de imagen 1:1 en Ficha de Producto (`producto.$id.tsx`): contenedor principal en `aspect-square` idéntico al catálogo y miniaturas (`w-20 h-20`), eliminando recortes laterales de arreglos florales                                                                                                            | Alta      | ✅     | Solicitud Cliente (v1.13.1)          |

> **Detalle RF-003a (Navegación híbrida padre/hijos):** Al navegar hacia una categoría con subcategorías como `/categoria/tulipanes`, `/categoria/arreglos-florales` o `/categoria/defuncion` (Condolencias), el usuario visualiza en la cabecera los accesos directos a cada subcategoría (`/categoria/tulipanes/en-caja`, `/categoria/defuncion/coronas-funebres`, etc.) y simultáneamente, en la parte inferior, la lista agregada de todos los productos pertenecientes a cualquiera de sus hijas mediante la consulta Supabase `getProductosPorCategorias`. En `v1.13.3`, se normalizó el catálogo de Condolencias ingiriendo las 40 fotos 4K en estudio clasificadas en sus 4 subcategorías (Coronas Fúnebres, Cruces, Lágrima con Pedestal, Lágrimas), reclasificando la `Corona Homenaje Sublime Paz Eterna` desde Inauguración y retirando el `Arreglo Festivo Luz Dorada N° 4` hacia Arreglos Premium.
>
> **Detalle RF-003b (Normalización y alias de categorías):** Para prevenir errores 404 cuando la administradora o un visitante accede a rutas abreviadas como `/categoria/amor`, el sistema consulta un diccionario declarativo de alias en `src/lib/categorias-utils.ts` que redirige inmediatamente a la subcategoría correcta (`amor` -> `amor-aniversario`, `aniversario` -> `amor-aniversario`, `cumple` -> `cumpleanos`, etc.). Si una categoría consultada en `/categoria/$slug` posee un `parent_id`, se resuelve el slug del padre y se redirige con HTTP 301/302 a `/categoria/$padre/$slug`, asegurando una estructura URL canónica y consistente.
>
> **Detalle RF-005a (Header con scroll natural):** El elemento `<header>` utiliza posicionamiento `relative z-30` en lugar de `sticky top-0`, permitiendo que al desplazarse hacia abajo el encabezado suba fluidamente junto con el contenido de la página, liberando un 100% de la altura de pantalla útil para la exploración de arreglos florales.
>
> **Detalle RF-009a, RF-009b y RF-009c (Paginación "Ver más" y proporción 1:1 cuadrada):** Los filtros y el ordenamiento operan sobre la colección filtrada en memoria montando 24 tarjetas por lote cuando recibe `tamanoLote={24}`. Tanto en `ProductGrid` como en el Home (`Novedades`) y en la Ficha de Detalle (`producto.$id.tsx`), las imágenes se muestran en proporción cuadrada estricta 1:1 (`aspect-square`), garantizando que los arreglos florales se aprecien completos con su aire perimetral original sin ningún tipo de recorte lateral ni superior/inferior.

---

## 2. Producto individual

| ID     | Requisito                                                                                       | Prioridad | Estado | Fuente                      |
| ------ | ----------------------------------------------------------------------------------------------- | --------- | ------ | --------------------------- |
| RF-010 | Ficha `/producto/:id` con imagen principal, miniaturas, breadcrumb, nombre, precio, descripción | Alta      | ✅     | CLAUDE §6.2                 |
| RF-011 | Badge de tag dinámico con color corporativo configurado en panel admin                          | Baja      | ✅     | CLAUDE §6.2, §7             |
| RF-012 | Selector de cantidad (mínimo 1)                                                                 | Media     | ✅     | CLAUDE §6.2                 |
| RF-013 | Botón "Agregar al carrito" abre el drawer lateral interactivo                                   | Alta      | ✅     | CLAUDE §6.2                 |
| RF-014 | Botón "Comprar ahora" agrega y navega directamente al checkout                                  | Media     | ✅     | CLAUDE §6.2                 |
| RF-015 | Nota informativa de distritos cubiertos y tiempos de entrega                                    | Baja      | ✅     | CLAUDE §6.2                 |
| RF-016 | Carrusel de productos recomendados y relacionados                                               | Baja      | ✅     | CLAUDE §6.2                 |
| RF-017 | Botón rápido "Agregar al carrito" en tarjetas del Home (`Novedades.tsx`)                        | Media     | ✅     | Solicitud Cliente (Home UI) |
| RF-018 | Botón "Compartir" en tarjetas del Home (`Novedades.tsx`) vía Web Share API o portapapeles       | Baja      | ✅     | Solicitud Cliente (Home UI) |
| RF-019 | Galería de imágenes sticky en ficha de producto calibrada con offset superior `lg:top-8`        | Media     | ✅     | Solicitud Cliente (v1.4.0)  |

---

## 2.1. Experiencia de Home, Colecciones y Páginas Editoriales

| ID     | Requisito                                                                                                                                        | Prioridad | Estado | Fuente                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ------ | -------------------------- |
| RF-025 | Sección de colecciones en Home con diseño Collage Bento editorial asimétrico (`CategoryShowcase.tsx`)                                            | Media     | ✅     | Solicitud Cliente (v1.2.0) |
| RF-026 | Página de marca independiente y dedicada `/nosotros` (`src/routes/nosotros.tsx`)                                                                 | Media     | ✅     | Solicitud Cliente (v1.1.0) |
| RF-027 | Retiro de secciones no prioritarias del Home (ocasiones y "Nosotros" incrustado) para unificar foco en conversión                                | Media     | ✅     | Solicitud Cliente (v1.1.0) |
| RF-028 | Calibración responsiva armónica en carrusel de novedades (`Novedades.tsx`) para pantallas de laptop                                              | Alta      | ✅     | Solicitud Cliente (v1.3.5) |
| RF-029 | Sustitución de colecciones de bajo catálogo (_Nacimientos_, _Box Luxury_) por colecciones emblemáticas (_Cumpleaños_, _Ramos_) con fotos HD WebP | Media     | ✅     | Solicitud Cliente (v1.3.0) |

> **Detalle RF-025 (Bento Collage Editorial):** Presenta una composición editorial con microinteracciones de escala (`scale-105`), tipografía `Cormorant Garamond`, 1 tarjeta feature vertical de 2 filas, 1 tarjeta horizontal de 2 columnas, badges con conteo dinámico de productos por categoría y fotografías WebP de alta definición.
>
> **Detalle RF-026 (Página `/nosotros`):** Proporciona la identidad y narrativa de la boutique de Miraflores fuera de la página de aterrizaje, incorporando historia, pilares de arte floral, selección consciente de flores, tiempos de despacho y ubicación del atelier.
>
> **Detalle RF-028 (Escalabilidad en Laptops):** Ajuste del ancho de tarjeta a `230px-250px` y altura a `~340px`, garantizando que en monitores de 1366×768 o 1440×900 quepan 5 tarjetas completas sin sobrepasar el marco visual del usuario.

---

## 3. Carrito

| ID     | Requisito                                                                            | Prioridad | Estado | Fuente      |
| ------ | ------------------------------------------------------------------------------------ | --------- | ------ | ----------- |
| RF-020 | Carrito global en Zustand, persistente durante la navegación, en memoria (sin BD)    | Alta      | ✅     | CLAUDE §6.1 |
| RF-021 | Drawer lateral con overlay, lista de items, miniatura, precio, cantidad ± y eliminar | Alta      | ✅     | CLAUDE §6.1 |
| RF-022 | Contador de items reactivo en el ícono del header                                    | Media     | ✅     | CLAUDE §6.1 |
| RF-023 | Footer del drawer con subtotal y botón directo a checkout                            | Alta      | ✅     | CLAUDE §6.1 |
| RF-024 | Estado vacío con mensaje ilustrado y CTA de exploración al catálogo                  | Baja      | ✅     | CLAUDE §6.1 |

---

## 4. Checkout y delivery por distritos

| ID     | Requisito                                                                   | Prioridad | Estado | Fuente         |
| ------ | --------------------------------------------------------------------------- | --------- | ------ | -------------- |
| RF-030 | Redirect a home si el carrito está vacío al intentar acceder                | Media     | ✅     | CLAUDE §6.3    |
| RF-031 | Formulario datos del cliente (nombre, teléfono +51, email)                  | Alta      | ✅     | CLAUDE §6.3    |
| RF-032 | Formulario de entrega (distrito, dirección, referencia, fecha, hora, notas) | Alta      | ✅     | CLAUDE §6.3    |
| RF-033 | Al elegir distrito se aplica automáticamente su costo de delivery al total  | Alta      | ✅     | Cotización 3.2 |
| RF-034 | Resumen del pedido con subtotal + delivery + total consolidado              | Alta      | ✅     | CLAUDE §6.3    |
| RF-035 | Validaciones inline con Zod / React Hook Form                               | Alta      | ✅     | CLAUDE §6.3    |
| RF-036 | Registro del pedido en BD con número `FM-XXXXXX` y estado inicial           | Alta      | ✅     | CLAUDE §6.3    |

---

## 5. Pago (IZIPay)

| ID     | Requisito                                                      | Prioridad | Estado | Fuente          |
| ------ | -------------------------------------------------------------- | --------- | ------ | --------------- |
| RF-040 | El cliente paga con IZIPay directamente desde la web           | **Alta**  | ❌     | Cotización 3.3  |
| RF-041 | Confirmación automática del pago antes de procesar el pedido   | **Alta**  | ❌     | Cotización 3.3  |
| RF-042 | Integración vía Edge Function (credenciales nunca en frontend) | **Alta**  | ❌     | CLAUDE §10, §16 |
| RF-043 | Webhook que actualiza el pedido a "pagado"                     | **Alta**  | ❌     | CLAUDE §10      |
| RF-044 | Ambientes Sandbox y Producción separados                       | Alta      | ❌     | CLAUDE §10      |

> **Nota:** La integración formal de IZIPay se encuentra en espera de entrega de credenciales transaccionales de producción por parte de Sofía. En la actualidad, el pedido se guarda en Supabase y se ofrece coordinación y confirmación vía WhatsApp.

---

## 6. Confirmación de pedido

| ID     | Requisito                                                               | Prioridad | Estado | Fuente      |
| ------ | ----------------------------------------------------------------------- | --------- | ------ | ----------- |
| RF-050 | Página `/confirmacion` con número de pedido, resumen y datos de entrega | Alta      | ✅     | CLAUDE §6.4 |
| RF-051 | Redirect a home si se accede a la ruta sin un pedido generado           | Baja      | ✅     | CLAUDE §6.4 |
| RF-052 | CTA a WhatsApp con mensaje pre-armado y número de pedido                | Media     | ✅     | CLAUDE §6.4 |

---

## 7. Panel de administración

| ID     | Requisito                                                                        | Prioridad | Estado | Fuente                     |
| ------ | -------------------------------------------------------------------------------- | --------- | ------ | -------------------------- |
| RF-060 | Login admin y protección de rutas `/admin/*` mediante Supabase Auth              | Alta      | ✅     | CLAUDE §12                 |
| RF-061 | CRUD de productos (crear, editar, eliminar, fotos, precios, activo)              | Alta      | ✅     | CLAUDE §13, Cotización 3.4 |
| RF-062 | CRUD de categorías y colecciones del home                                        | Alta      | ✅     | CLAUDE §13                 |
| RF-063 | Gestión de distritos y tarifas de delivery                                       | Alta      | ✅     | Cotización 3.2             |
| RF-064 | Gestión de banners, popup, ocasiones y tags del home                             | Media     | ✅     | CLAUDE §13                 |
| RF-065 | Vista de pedidos con detalle completo (cliente, productos, distrito, montos)     | Alta      | ✅     | Cotización 3.4             |
| RF-066 | Cambio de estado del pedido con un clic                                          | Alta      | ✅     | Cotización 3.4             |
| RF-067 | Configuración general (WhatsApp, correo, horario, redes, libro de reclamaciones) | Media     | ✅     | CLAUDE §13, §15            |
| RF-068 | Upload de imágenes a Supabase Storage con previsualización                       | Media     | ✅     | CLAUDE §13                 |
| RF-069 | Reordenamiento con flechas ↑↓ y conmutador de estado activo inline               | Baja      | ✅     | CLAUDE §13                 |

---

## 7.1. Promociones, Popup y Fidelización

| ID      | Requisito                                                                                                                                                                       | Prioridad | Estado      | Fuente                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ----------- | --------------------------- |
| RF-064a | Listón lateral permanente de suscripción en color rosa (`#C4848A`)                                                                                                              | Media     | 🔄 Retirado | Solicitud Cliente (v1.0.5)  |
| RF-064b | Popup modal Club Florería Miraflores: formato horizontal en 2 columnas en laptop/desktop (altura $\le 400$px), retardo de 8s, velo suave y captura de celular (+51) no invasiva | Media     | ✅          | Solicitud Cliente (v1.12.4) |

> **Nota sobre RF-064a:** El botón flotante lateral fue removido a solicitud explícita del cliente para mantener la interfaz completamente limpia y despojada de elementos adhesivos en los bordes laterales.

> **Especificación técnica RF-064b (Opción A — Layout Apaisado No Invasivo):**
>
> 1. **Diseño en Desktop / Laptop (`md:`):** Disposición horizontal apaisada de 2 columnas (`max-w-2xl`, altura contenida ~360px a 380px) ocupando menos del 55% del alto de la pantalla, evitando la saturación visual en laptops de 1366×768 o 1440×900. Columna izquierda visual (40%) con fotografía promocional o isotipo de la marca, y columna derecha de formulario (60%).
> 2. **Diseño en Móvil:** Disposición vertical compacta con banner superior delgado (`h-24`) y formulario optimizado con inputs de altura reducida (`h-9` a `h-10`) y límite `max-h-[92vh]` con scroll interno si fuese necesario, sin desbordar el viewport ni generar scroll horizontal.
> 3. **Retardo y Velo No Invasivos:** Aparición retardada a los 8 segundos (8000ms) para permitir al visitante examinar el catálogo antes de cualquier interrupción. Velo de fondo suavizado (`bg-black/35 backdrop-blur-2xs`) para no oscurecer agresivamente el home.
> 4. **Captura y Consentimiento Legal:** Campos obligatorios de Nombre completo (2-60 caracteres) y Teléfono móvil (+51, 9 dígitos comenzando en 9), casilla obligatoria de consentimiento con enlace a `/privacidad` (`CONSENTIMIENTO_TEXTO`), inserción en Supabase vía `insertarSuscriptor` (origen: `popup_home`).
> 5. **Control de Frecuencia:** Máximo 1 sola vez por sesión (`sessionStorage.setItem("fm_popup_seen", "1")`), y supresión permanente si el usuario ya está suscrito (`localStorage.getItem("fm_subscribed") === "true"`).

---

## 7.2. Resolución de Incidencias, Usabilidad y Resiliencia en Administración

| ID      | Requisito                                                                                                                                                                          | Prioridad | Estado | Fuente                         |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ | ------------------------------ |
| RF-064c | Normalización y resolución automática de alias de tags (`tag-utils.ts`) para mantener colores dinámicos                                                                            | Alta      | ✅     | Incidencia Reportada           |
| RF-061a | Feedback visual inmediato al guardar/editar producto (banner de éxito, resalte de fila en ámbar y auto-scroll)                                                                     | Alta      | ✅     | Incidencia Reportada           |
| RF-061b | Control de posición en catálogo (`orden` numérico editable), botón "★ Destacar al inicio (#1)", filtro "Orden en tienda" y enlace de verificación en vivo `[Ver en tienda en vivo →]` | Alta      | ✅     | Incidencia Amor / Auditoría    |
| RF-062b | Blindaje de sesión administrativa (`ensureAdminSession()`) e invalidación de caché reactiva en mutaciones CRUD de categorías (`/admin/categorias`)                                 | Alta      | ✅     | Seguridad y Auditoría Operativa |
| RF-SES1 | Auto-recuperación de sesión y refresh proactivo de tokens antes de mutaciones críticas                                                                                            | Alta      | ✅     | Auditoría Sesión / RNF-07      |
| RF-SES2 | Modal de re-autenticación in-situ sin pérdida de formulario si expira el JWT durante la edición de productos                                                                       | Alta      | ✅     | Auditoría Sesión / Usabilidad  |
| RF-SES3 | Persistencia reactiva de borradores en tiempo real en `localStorage` con borrado automático tras guardado exitoso                                                                   | Alta      | ✅     | Auditoría Pérdida de Datos     |

---

## 8. Estados del pedido

| ID     | Requisito                                     | Prioridad | Estado | Fuente        |
| ------ | --------------------------------------------- | --------- | ------ | ------------- |
| RF-070 | Estado "Recibido" (`pendiente`, pedido registrado) | Media     | ✅     | Cotización §2 |
| RF-071 | Estado "En preparación" (`en_preparacion`)         | Media     | ✅     | Cotización §2 |
| RF-072 | Estado "En camino"                            | Media     | ✅     | Cotización §2 |
| RF-073 | Estado "Entregado"                            | Media     | ✅     | Cotización §2 |

---

## 9. Notificaciones

| ID     | Requisito                                                     | Prioridad | Estado | Fuente         |
| ------ | ------------------------------------------------------------- | --------- | ------ | -------------- |
| RF-080 | Notificación por correo al recibir un nuevo pedido            | **Alta**  | ❌     | Cotización 3.4 |
| RF-081 | (Fase 3) Aviso al admin + correo al cliente tras pago exitoso | Media     | ❌     | CLAUDE §10     |

---

## 10. Libro de reclamaciones

| ID     | Requisito                                                                 | Prioridad | Estado | Fuente     |
| ------ | ------------------------------------------------------------------------- | --------- | ------ | ---------- |
| RF-090 | Página `/libro-de-reclamaciones` con formulario según normativa peruana   | Media     | ✅     | CLAUDE §5  |
| RF-091 | Gestión y visualización de reclamaciones desde el panel de administración | Baja      | ✅     | CLAUDE §13 |

---

## 10.1. Reseñas y Testimonios Reales (Fase 07)

| ID     | Requisito                                                                                                                   | Prioridad | Estado | Fuente                           |
| ------ | --------------------------------------------------------------------------------------------------------------------------- | --------- | ------ | -------------------------------- |
| RF-100 | Página pública `/resenas` con grilla de tarjetas, estrellas, texto expandible, nombre, fecha y foto opcional                | Alta      | ✅     | Prompt 07 (Decisión Jack)        |
| RF-101 | Resumen de Google («★ 4,8 · 129 reseñas») y botón "Ver todas en Google" basado en datos reales de `config`                  | Alta      | ✅     | Prompt 07 (Decisión Jack)        |
| RF-102 | Franja carrusel horizontal en Home debajo de Colecciones, con regla: `mostrar_resenas_home = true` y >= 3 activas           | Media     | ✅     | Prompt 07 (Decisión Jack)        |
| RF-103 | Enlace a `/resenas` en Footer y en sitemap.xml (sin JSON-LD artificial según directrices de Google)                         | Media     | ✅     | Prompt 07 (SEO)                  |
| RF-104 | Módulo admin `/admin/testimonios`: CRUD, selector visual 1-5 estrellas, fotos WebP, aviso de no inventar y fallback SQL 007 | Alta      | ✅     | Prompt 07 (Panel Administrativo) |
| RF-105 | Normalización de fechas de reseñas a formato «mes año» (ej. «ago. 2026») sin días aproximados ficticios                     | Media     | ✅     | Calibración Jack                 |

## 10.2. Mural de Recuerdos y Momentos Reales (Pivote Estratégico Fase 09/Recuerdos)

_Decisión estratégica del negocio: Se reemplaza el blog convencional de guías botánicas/teóricas por un **Mural de Recuerdos de Entrega** interactivo tipo collage/polaroid. Este mural exhibe fotografías reales de entregas y momentos especiales en Lima, asociadas a la ocasión (cumpleaños, aniversario, amor, graduación, etc.), distrito y arreglo floral entregado para maximizar la prueba social y la conversión directa hacia el catálogo y WhatsApp._

| ID     | Requisito                                                                                                                                                     | Prioridad | Estado | Fuente                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ | ----------------------- |
| RF-110 | Página pública `/recuerdos` (Mural): galería tipo collage/polaroid con fotos reales, filtros por ocasión y distrito, paginación y redirección 301 de `/blog`  | Alta      | ✅     | Pivote Estratégico Jack |
| RF-111 | Detalle `/recuerdos/$slug`: foto real HD en WebP, ocasión, distrito, dedicatoria/frase breve auténtica y 404 limpio si no existe o es borrador                | Alta      | ✅     | Pivote Estratégico Jack |
| RF-112 | Conversión directa «Flores de este recuerdo»: bloque con el producto entregado (precio, foto) y botón para pedirlo al carrito o WhatsApp prellenado           | Media     | ✅     | Conversión Cruzada Jack |
| RF-113 | Panel `/admin/recuerdos`: CRUD completo, asociación a foto WebP, distrito, ocasión, producto entregado, fecha, publicado y diálogo propio de eliminación      | Alta      | ✅     | Panel Admin Jack        |
| RF-114 | Optimización multimedia: fotos de entrega en WebP en Storage con miniaturas responsivas vía `subirImagenConMiniaturas`                                        | Alta      | ✅     | Rendimiento y Storage   |
| RF-115 | SEO local y Social Proof: Open Graph con foto real, meta tags orientados a distritos de Lima y ocasiones, sitemap.xml dinámico y marcado Schema.org           | Alta      | ✅     | SEO Técnico Jack        |
| RF-116 | Franja carrusel «Recuerdos de entrega» en Home debajo de reseñas con hasta 8 fotos 4:5, snap en móvil, flechas desktop y regla de 0 publicaciones (null)      | Alta      | ✅     | Decisión Jack           |
| RF-117 | Protocolo de Privacidad y Consentimiento: casilla obligatoria de autorización en admin, campos opcionales sin datos inventados, fotos anonimizadas en Storage | Alta      | ✅     | Seguridad Legal Jack    |
| RF-118 | Orden taxonómico calibrado de submenús (Ocasión, Condolencias, Complementos) y visibilidad incondicional de complementos creados por Sofía sin borrar productos | Alta      | ✅     | Requerimiento Sofía / Jack |
| RF-119 | Franjas editoriales de tags en Home: secuencia inicial con «Ofertas especiales» → «Orquídeas» (vinculando categoría sin mutar productos), y sección «Globos para enamorar» posicionada estratégicamente debajo de «Explora nuestras colecciones» | Alta      | ✅     | Requerimiento Sofía / Jack |
| RF-120 | Navbar desktop responsivo adaptable en laptops: eliminación de desbordamiento horizontal mediante micropadding, gaps dinámicos y adaptación armónica | Alta      | ✅     | Auditoría UX Jack / Sofía |
| RF-121 | Reestructuración taxonómica Sofía (SQL 015): «Novedades» reubicada como subcategoría en «Ocasión» (orden 8), «Orquídeas» promovida a categoría Padre en menú con subcategoría «Orquídeas Fiesta Prom», y envoltorio multilínea centrado (`flex-wrap`) en resolución 100% | Alta      | ✅     | Solicitud Sofía / Jack     |
| RF-122 | Descripciones enriquecidas con formato Markdown seguro en ficha de producto (`ReactMarkdown` + `formatProductMarkdown`) y editor dual *Escribir / Vista previa* con barra rápida (`+ Viñeta`, `Negrita`) en `/admin/productos` | Alta      | ✅     | Solicitud Sofía / Jack     |
| RF-125 | Descripción SEO editable por categoría y subcategoría (`categorias.descripcion`, migración `030`): campo en `/admin/categorias`, bloque superior colapsable («Ver más») en `/categoria/$slug` y `/categoria/$slug/$sub`, `meta description`, `og:description`, Schema `CollectionPage` y columna en CSV | Alta      | ✅     | Solicitud Donny / SEO      |
| RF-123 | Ocultación suave sin borrado destructivo (*soft-hide* mediante conmutadores `activo` / `publicado`) en productos, categorías, banners, testimonios y recuerdos, más limpieza automática en Storage al eliminar definitivamente un producto sin referencias compartidas | Alta      | ✅     | Solicitud Jack / Sofía     |
| RF-124 | Descubribilidad para agentes de IA (*Agentic Browsing* `2/2`): archivo estructurado `/llms.txt` con catálogo, cobertura en Lima y canales oficiales, más marcado `BreadcrumbList` JSON-LD en categorías, subcategorías y productos | Alta      | ✅     | Auditoría SEO / QA Jack    |

## 11. Requisitos No Funcionales (RNF)

| ID     | Requisito                                                                                                                     | Prioridad | Estado | Fuente                     |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- | --------- | ------ | -------------------------- |
| RNF-01 | Diseño responsivo calibrado para smartphones, tablets y pantallas de laptops                                                  | Alta      | ✅     | Cotización 3.1             |
| RNF-02 | Identidad de marca (paleta crema/tierra/rosa, logo e isotipo vectoriales)                                                     | Alta      | ✅     | Cotización 3.1, CLAUDE §4  |
| RNF-03 | SEO Técnico: canonical autorreferencial dinámico por ruta, Open Graph `es_PE`, `noindex` en admin/checkout y `robots.txt`     | Alta      | ✅     | CLAUDE §14 / QA SEO        |
| RNF-04 | Schema.org estructurado (`Florist`, `Product`, `BreadcrumbList`) serializado con escape anti-XSS `safeJsonLd()`               | Alta      | ✅     | CLAUDE §14 / QA Seguridad  |
| RNF-05 | Seguridad BD y Storage (`SQL 005` + `SQL 016`): RLS en 14 tablas, `is_admin()` `SECURITY INVOKER`, trigger anti-tampering `trg_pedidos_zz_integridad_precios` y bloqueo de políticas temporales | Alta      | ✅     | CLAUDE §3, §11 / QA RLS    |
| RNF-06 | Optimización de imágenes en formato WebP con compresión de alto rendimiento                                                   | Media     | ✅     | CLAUDE §14, §18            |
| RNF-07 | Feedback de errores al usuario (toasts/banners), compilación sin errores                                                      | Media     | ✅     | CLAUDE §18                 |
| RNF-08 | Dominio propio configurado para producción                                                                                    | Media     | —      | Cotización 3.5 (operativo) |
| RNF-09 | Manual de uso + capacitación 1h + 1 mes de soporte                                                                            | Media     | ❌     | Cotización 3.5 (servicio)  |
| RNF-10 | Encuadre fotográfico inteligente (`objectPosition: center 18%`): preservación superior para evitar cortes de rostros y globos | Alta      | ✅     | Diagnóstico Sofía / Jack   |
| RNF-11 | Homogeneidad de altura y alineación en tarjetas (`h-full`, `min-h` en título, `mt-auto` en pie)                               | Alta      | ✅     | Diagnóstico Sofía / Jack   |
| RNF-12 | Bypass de caché CDN (Vercel Edge) para administradores (cookies `sb-*`) e invalidación pública responsiva con TTL 15s           | Alta      | ✅     | Incidencia Amor / Rendimiento |
| RNF-13 | Integridad referencial y preservación absoluta de catálogo (cero `DELETE` en categorías con productos; solo actualización `parent_id`) | Alta      | ✅     | Seguridad de Datos / Jack  |
| RNF-14 | Paridad taxonómica en panel administrativo: coherencia en selectores de asignación y listados en `/admin/categorias` y `/admin/productos` | Alta      | ✅     | Usabilidad Sofía / Admin   |
| RNF-15 | Salud de Supabase Storage, `Cache-Control: public, max-age=31536000` (1 año) en el 100% de objetos S3, simetría 1:1:1 de miniaturas (`thumbs/480`, `thumbs/960`, original `<= 1600px`), 0 huérfanos y File Egress `< 1.2 MB` por lote de 24 tarjetas en catálogo | Alta      | ✅     | Auditoría Storage / Egress Jack |
| RNF-16 | GEO-Targeting Local Lima Metropolitana (`<html lang="es-PE">`, `geo.region="PE-LIM"`, `geo.placename="Miraflores, Lima"`, coordenadas `-12.1217;-77.0298`) | Alta      | ✅     | Auditoría SEO / GEO Jack   |
| RNF-17 | Resiliencia bajo carga y concurrencia certificada (`> 250 req/s`, `0%` tasa de error, `P95 < 900 ms` en Vercel Edge + Supabase) | Alta      | ✅     | Auditoría Stress QA Jack   |
| RNF-18 | Accesibilidad WCAG 2.1 AA en textos secundarios y breadcrumbs (`#5C4D42`, ratio `>= 4.5:1`), logo comprimido (`11 KB`) y precarga SSR del Hero LCP | Alta      | ✅     | Auditoría PageSpeed Jack   |

---

## 12. Resumen para el análisis de cumplimiento

- **Completitud Funcional y No Funcional de la Tienda:** **96%** de los requerimientos operativos, de seguridad, SEO/GEO y eficiencia de Storage/Egress se encuentran activos y certificados en producción (`v1.14.0`).
- **Bloqueantes Externos (Fase 3):**
  - Pasarela IZIPay (RF-040 a RF-044) en espera de credenciales comerciales del comercio.
  - Servicio de Correo Transaccional (RF-080).
- **Últimas Mejoras Incorporadas con Éxito:**
  - Saneamiento integral de Supabase Storage y File Egress: `3,033` archivos con simetría 100% (`984×3` en productos), `0` huérfanos, `-43.4%` de peso neto en S3 (`490.45 MB` -> `277.41 MB`), `-97%` de File Egress en catálogo y `Cache-Control: max-age=31536000` en S3 (RNF-15).
  - Blindaje SQL 016 con trigger anti-tampering de precios en PostgreSQL, políticas de Storage cerradas a `is_admin()` e índices FK (RNF-05).
  - SEO canónico dinámico por ruta, `BreadcrumbList` con `safeJsonLd()`, GEO-targeting `PE-LIM` y `/llms.txt` (RF-124, RNF-03, RNF-04, RNF-16).
  - Descripciones en Markdown con vista previa en Admin y soft-hide sin pérdida de catálogo (RF-122, RF-123).
