# SDD — Descripción SEO Editable por Categoría y Subcategoría

**Fecha:** 28 de diciembre de 2026  
**Estado:** Implementado  
**Migración SQL:** `docs/sql/030-categorias-descripcion.sql`  
**Requisito relacionado:** `RF-125`

---

## 1. Problema de Negocio y SEO

Las páginas de colección (`/categoria/$slug`, ej. *Arreglos Fúnebres*) y subcategoría (`/categoria/$slug/$sub`, ej. *Coronas Fúnebres*) renderizaban únicamente el título `H1` y la grilla de productos, sin texto introductorio propio ni descripción SEO personalizada:

- El `<meta name="description">` y `og:description` eran genéricos (`"Explora <Categoría> en Florería Miraflores. Delivery en Lima."`).
- El equipo comercial/SEO (Donny / Sofía) no podía redactar textos optimizados con palabras clave locales por colección desde `/admin/categorias`.

---

## 2. Requisitos Funcionales (RF) y No Funcionales (RNF)

- **RF-125a (Modelo de Datos):** Agregar columna opcional `descripcion text NULL` en `public.categorias` (`030-categorias-descripcion.sql`).
- **RF-125b (Panel `/admin/categorias`):** Incorporar campo `<textarea>` **«Descripción SEO (opcional)»** al crear y editar tanto categorías padre como subcategorías, con guía de longitud recomendada (ideal 120–300 caracteres; máximo 1200 caracteres), purga automática de caché al guardar e inclusión de la columna `Descripción` en la exportación CSV.
- **RF-125c (Bloque superior en Tienda Pública):** En `/categoria/$slug` y `/categoria/$slug/$sub`, mostrar el bloque descriptivo debajo del título y encima de la grilla de productos únicamente cuando `descripcion` tenga contenido no vacío.
- **RF-125d (SEO Técnico Automático):**
  - Generar `<meta name="description">` y `og:description` desde `descripcion` (normalizando saltos de línea y recortando limpiamente a ≤ 160 caracteres) con fallback automático al texto actual si está vacía.
  - Emitir Schema.org `CollectionPage` JSON-LD con `name`, `url` y `description` (además del `BreadcrumbList` existente).
- **RNF-01 (Protección de conversión móvil y LCP):** Si la descripción supera 220 caracteres o 2 párrafos, el componente `CategoryDescription` muestra un recorte limpio (`line-clamp-2 sm:line-clamp-3`) con botón **«Ver más / Ver menos»**, manteniendo el texto **100% presente en el DOM SSR** para indexación de Google sin empujar los productos hacia abajo en móvil.
- **RNF-02 (Retrocompatibilidad y Seguridad):** Fallback tolerante (`42703` / `PGRST204`) en `/admin/categorias` si la migración no se hubiera aplicado aún; texto renderizado como texto plano seguro (sin HTML crudo / cero riesgo XSS); RLS intacta (`public.is_admin()`).

---

## 3. Arquitectura de Componentes y Helpers

1. **`src/lib/categorias-utils.ts`:**
   - `buildCategoriaMetaDescription(nombre, descripcion, padreNombre?)`: limpia espacios/saltos de línea, recorta a ≤ 160 caracteres respetando palabras completas (añadiendo `…` si trunca) y cae al fallback SEO por defecto cuando está vacía.
2. **`src/components/CategoryDescription.tsx`:**
   - Componente reutilizable con diseño editorial acorde a Florería Miraflores (`#5C4D42`, borde sutil `#E8DDD0`), soporte multi-párrafo y toggle accesible (`aria-expanded`) **«Ver más» / «Ver menos»** cuando el texto es largo.
3. **`src/routes/categoria.$slug.tsx` y `src/routes/categoria.$slug.$sub.tsx`:**
   - Renderizan `<CategoryDescription descripcion={...} />` en el espacio superior (tanto con productos como en estado vacío) y actualizan `head()` + JSON-LD `CollectionPage`.
4. **`src/routes/admin/categorias.tsx` + `src/lib/csv-export.ts`:**
   - Campo `Descripción SEO (opcional)` en el modal de categoría/subcategoría + columna `Descripción` en CSV + purga automática de caché (`invalidateCategoryCache`).

---

## 4. Plan de Pruebas

- **Unitarias (`tests/unit/categorias-utils.test.ts` y `tests/unit/csv-export.test.ts`):**
  - `buildCategoriaMetaDescription` con descripción vacía, corta, multilínea, larga (> 160 chars) y subcategoría con padre.
  - `mapCategoriasToCsvRows` incluyendo la columna `Descripción`.
- **Componente (`tests/unit/category-description.test.tsx`):**
  - No renderiza nada cuando `descripcion` es `null` o espacios.
  - Renderiza texto corto sin botón «Ver más».
  - Renderiza texto largo con `line-clamp` inicial y alterna «Ver más» / «Ver menos» manteniendo el texto completo en el DOM.
- **E2E (`Playwright`) y RLS en vivo (`npm run test:rls`):**
  - Verificar navegación y renderizado limpio en `/categoria/$slug` y `/categoria/$slug/$sub`, y 19/19 tests RLS tras aplicar la migración `030`.
