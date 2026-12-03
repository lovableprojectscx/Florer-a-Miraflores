# SDD — PageSpeed Móvil, Banners 4K Real WebP y Accesibilidad 100

**Rama:** `perf/pagespeed-4k-a11y`  
**Objetivo:** Llevar rendimiento móvil de `85` a `92+` y accesibilidad de `96` a `100` manteniendo **cero degradación visual** (imágenes siempre nítidas en WebP 4K) y **cero regresiones funcionales o SEO**.

---

## 1. Principios e Invariantes No Negociables

1. **Calidad 4K WebP Intacta:**
   - Raíces de productos/categorías: `2048–4096 px` WebP `q90`.
   - Raíces de banners desktop (`Hero` 8:3): **`3840 px`** WebP `q90` (`3840×1440 px` nativo).
   - Miniaturas responsive: `thumbs/960` (`q86`) y `thumbs/480` (`q84`) únicamente donde el tamaño visual del slot lo justifique sin pixelación ni borrosidad.
2. **Único Candidato LCP en Carga Inicial:**
   - Solo el primer banner del `Hero` (`index === 0`) usa `loading="eager"` y `fetchPriority="high"`.
   - Todas las tarjetas de `CategoryShowcase` y secciones inferiores al fold usan `loading="lazy"` (sin precarga competitiva `2048w` en `<head>`).
3. **Ruta Crítica sin Bloqueos de Terceros:**
   - Tipografía `DM Sans` servida desde assets locales `.woff2` (`public/fonts/`) con `font-display: swap` en lugar de `<link rel="stylesheet" href="https://fonts.googleapis.com/...">` síncrono.
4. **Accesibilidad WCAG 2.1 AA (`>= 4.5:1`):**
   - `--muted-foreground` y textos secundarios editoriales (`Footer`, `AnnouncementBar`, etiquetas auxiliares) con contraste verificado `>= 4.5:1` sobre fondo blanco `#FFFFFF` y marfil `#FAF8F5`.
   - Enlaces repetidos (`Ver más productos`) diferenciados mediante `aria-label` único por sección/etiqueta (`Ver más productos de <nombre>`), preservando el texto visible del botón.
5. **Compatibilidad CDN (Bunny CDN):**
   - `src/lib/image-utils.ts` soporta reescritura limpia opcional mediante `VITE_CDN_IMAGE_BASE_URL` para apuntar URLs públicas `/storage/v1/object/public/...` al Pull Zone del CDN sin alterar la base de datos ni romper el fallback a Supabase cuando la variable esté vacía.
6. **SEO en Producción vs Vercel:**
   - Se mantiene `X-Robots-Tag: noindex, nofollow` exclusivamente en `*.vercel.app` (por eso Lighthouse reporta SEO `69` en preview Vercel y `100/100` en `floreriamiraflores.com`).

---

## 2. Contratos por Módulo

| Archivo | Contrato Técnico |
| :--- | :--- |
| `src/routes/admin/banners.tsx` | `subirImagen` sube desktop con tope `3840 px` (`subirImagenConMiniaturas(file, BUCKET, 3840)`). Mantiene `1080 px` para `subirImagenMobile`. |
| `src/components/Hero.tsx` | Banner 0 `eager` + `fetchPriority="high"`; `originalWidth={3840}`, `sizes="100vw"`, evitando servir `thumbs/960` en viewports desktop/tablet (`>= 768px`) y pre-decodificando banners secundarios tras montar para transiciones instantáneas sin competir con el LCP inicial. |
| `src/routes/index.tsx` | Preload Hero en `head` alineado con `original: 3840`; secciones inferiores diferidas/aisladas limpiamente sin alterar SSR ni Schema.org. |
| `src/components/CategoryShowcase.tsx` | Todas las tarjetas (`i >= 0`) con `loading="lazy"` y `fetchPriority="low"`. |
| `src/routes/__root.tsx` + `src/styles.css` + `public/fonts/` | Eliminación del `<link>` bloqueante a `fonts.googleapis.com`; `@font-face` locales de `DM Sans` con `font-display: swap`. `--muted-foreground` ajustado a contraste `>= 4.5:1`. |
| `src/components/Header.tsx` | El menú drawer móvil se monta en DOM únicamente cuando está abierto (`mobileOpen === true`), reduciendo nodos iniciales en móvil. |
| `src/components/Novedades.tsx` | Enlaces `"Ver más productos"` en `TagSection` incluyen `aria-label={`Ver más productos de ${tag.nombre}`}`. |
| `src/lib/image-utils.ts` | Soporte opcional de `VITE_CDN_IMAGE_BASE_URL` en URLs públicas de Supabase Storage manteniendo intactos `thumbs/480`, `thumbs/960`, `revertirMiniatura` y `onImageThumbError`. |

---

## 3. Criterios de Aceptación y QA

- **Build & Checks:** `npm run verify` (`lint`, `typecheck`, `vitest run`, `vite build`) en verde (`0` errores).
- **E2E (`playwright test`):** toda la suite existente pasando + validaciones nuevas para `Hero` (LCP `fetchpriority="high"`, `3840w`), `CategoryShowcase` (`loading="lazy"`), contraste AA (`>= 4.5:1`), `aria-label` único en botones `"Ver más productos"`, y menú móvil funcional.
