# SDD v1.17 — Sincronía Caché SSR, Colecciones Nítidas, Paginación >1000 y Autogestión Admin

**Rama:** `fix/admin-cache-4k-collections`  
**Principio:** Mantener intacto el diseño público actual del storefront (tira completa y desplegables que ya aprueba el negocio), corrigiendo la desincronización Admin ↔ Vercel SSR, la baja resolución en tarjetas de Home, el límite de 1,000 filas de Supabase y la usabilidad operativa en `/admin`.

---

## 1. Contratos Técnicos

### A. Caché Inteligente en `src/lib/queries.ts`
- **Cliente / Navegador (`typeof window !== "undefined"`):** conserva `memoryCache` con `DEFAULT_TTL_MS = 60s`, `CATALOG_TTL_MS = 3 min`, `STATIC_TTL_MS = 5 min`, e invalidación inmediata mediante `invalidateCategoryCache` / `invalidateProductCache` / `clearQueryCache`.
- **Servidor SSR (`typeof window === "undefined"`):** limita cualquier TTL de `withMemoryCache` a **`SSR_TTL_MS = 15_000` (15 segundos)** para absorber picos de tráfico viral sin congelar 5 minutos los cambios del panel Admin.
- **Bypass inmediato `?fresh=1`:** si la solicitud a rutas SSR públicas (`/`, `/catalogo`, `/categoria/$slug`) llega con `?fresh=1` (usado desde el botón **"Ver tienda actualizada"** del panel Admin), el SSR ejecuta sin leer caché obsoleto (`clearQueryCache()` en SSR o `bypassCache` en esa petición) sin afectar `<link rel="canonical">` ni SEO.

### B. Paginación > 1,000 Filas (`fetchAllPaged`)
- En `src/lib/queries.ts`, `src/routes/admin/categorias.tsx` y `src/routes/admin/productos.tsx`, todas las consultas masivas de `productos` utilizan paginación por rangos `.range(from, from + 999)` en lotes de 1,000 filas.
- Si el objeto de consulta no implementa `.range` (p. ej. mocks unitarios de Vitest), cae de forma segura a `await query`.

### C. Colecciones Nítidas (`CategoryShowcase.tsx` + `image-optimizer.ts`)
- `src/components/CategoryShowcase.tsx`: todas las tarjetas (índices `0..5`) usan `anchoMiniatura={960}`, `anchosMiniatura={[960]}`, `originalWidth={2048}`, y `<source media="(min-width: 1024px)" srcSet={revertirMiniatura(img)} />` cuando la imagen es de Supabase Storage, conservando `loading="lazy"` y `fetchPriority="low"` para no competir con el Hero LCP.
- `src/lib/image-optimizer.ts`: `convertToWebP` y `generarMiniaturasWebP` soportan garantizar ancho mínimo en imágenes verticales para evitar miniaturas inferiores a `480px` / `960px` de ancho.

### D. Header Desktop y Panel Admin (`/admin/*`)
- `src/components/Header.tsx`: mantiene la estructura visual aprobada sin ocultar categorías tras un botón `"Más"`, optimizando levemente el espaciado horizontal (`gap-x-3.5 lg:gap-x-4 xl:gap-x-5`) para reducir cortes en laptops.
- `src/routes/admin.tsx`: oculta `"Ocasiones Home"` del menú lateral (`NAV_ITEMS`), pues `Occasions.tsx` no se renderiza en la portada pública actual.
- `src/routes/admin/categorias.tsx`:
  - Vista previa interactiva superior de la **Tira Principal** (orden con `← →` + indicador de subcategorías + enlace `"Ver tienda actualizada"`).
  - Conteo combinado por categoría (`activos` + `inactivos`) y badges claros: `Visible en web`, `Apagada (oculta)`, o `Oculta: 0 activos (X inactivos)`.
  - Selector explícito de ubicación en el formulario (`Menú Principal (Tira)` vs `Subcategoría dentro de ...`).
- `src/routes/admin/productos.tsx`:
  - `startImport` (Subida Masiva) elimina la doble compresión, sube a `2048px` WebP via `subirImagen`, permite seleccionar categoría destino opcional y advierte claramente sobre borradores/precios.
  - Filtro rápido **`Precio <= S/ 5`** y badge de alerta visual cuando un producto activo tiene `precio <= 5`.

---

## 2. Criterios de Aceptación QA
- `npm run verify` (`eslint`, `tsc --noEmit`, `vitest run`, `vite build`) en verde.
- Unit tests cubriendo caché cliente vs SSR `15s`, paginación `> 1000` filas, `CategoryShowcase` (`960w`/`2048w` + `loading="lazy"`), y ajuste de proporción en `image-optimizer`.
- Playwright E2E (`thumbnails.spec.ts`, `qa-pagespeed-4k-a11y.spec.ts`, `popup-modal.spec.ts`, `carrito.spec.ts`, `smoke.spec.ts`).
